const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const {
  sequelize,
  Gimnasio,
  Usuario,
  Plan,
  Producto,
  Socio,
  CorteCaja,
} = require('../models');
const { resend, enviarCorreoActivacion } = require('../config/mailer');

/**
 * Helper para sumar días a una fecha (YYYY-MM-DD).
 */
function sumarDias(fechaBase, dias) {
  const fecha = new Date(fechaBase);
  fecha.setDate(fecha.getDate() + dias);
  return fecha.toISOString().split('T')[0];
}

const SuperAdminController = {
  // ===========================================================================
  // 1. SUPERVISAR VENCIMIENTOS Y DASHBOARD GLOBAL DEL SAAS
  // ===========================================================================

  /**
   * Supervisa el estado de toda la plataforma SaaS y alertas de vencimiento.
   * GET /api/superadmin/dashboard
   */
  async obtenerDashboard(req, res) {
    try {
      const hoy = new Date().toISOString().split('T')[0];
      const enCincoDias = sumarDias(hoy, 5);

      const [
        totalGimnasios,
        gimnasiosActivos,
        gimnasiosSuspendidos,
        alertasVencimiento,
      ] = await Promise.all([
        Gimnasio.count(),
        Gimnasio.count({ where: { estado_saas: 'activo' } }),
        Gimnasio.count({ where: { estado_saas: 'suspendido' } }),
        Gimnasio.findAll({
          where: {
            estado_saas: 'activo',
            fecha_corte: {
              [Op.between]: [hoy, enCincoDias],
            },
          },
          order: [['fecha_corte', 'ASC']],
        }),
      ]);

      return res.status(200).json({
        ok: true,
        data: {
          total_gimnasios: totalGimnasios,
          activos: gimnasiosActivos,
          suspendidos: gimnasiosSuspendidos,
          alertas_vencimiento: alertasVencimiento,
        },
      });
    } catch (error) {
      console.error('Error en SuperAdminController.obtenerDashboard:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al obtener métricas globales del SaaS.',
      });
    }
  },

  // ===========================================================================
  // 2. LISTADO Y DETALLE DE GIMNASIOS (TENANTS)
  // ===========================================================================

  /**
   * Lista todos los gimnasios registrados con filtro opcional por estado y búsqueda.
   * GET /api/superadmin/gimnasios
   */
  async listarGimnasios(req, res) {
    try {
      const estadoFiltro = req.query.estado || req.query.estado_saas;
      const { q } = req.query;
      const whereCondition = {};

      if (estadoFiltro) {
        whereCondition.estado_saas = estadoFiltro;
      }

      if (q && q.trim() !== '') {
        const queryTerm = q.trim();
        whereCondition[Op.or] = [
          { nombre: { [Op.iLike]: `%${queryTerm}%` } },
          { telefono: { [Op.iLike]: `%${queryTerm}%` } },
        ];
      }

      const gimnasios = await Gimnasio.findAll({
        where: whereCondition,
        attributes: {
          include: [
            [
              sequelize.literal(
                '(SELECT COUNT(*)::int FROM socios AS s WHERE s.gimnasio_id = "Gimnasio"."id")'
              ),
              'total_socios',
            ],
          ],
        },
        include: [
          {
            model: Usuario,
            as: 'usuarios',
            where: { rol: 'admin' },
            required: false,
            attributes: ['id', 'nombre', 'email', 'cuenta_activa'],
          },
        ],
        order: [['creado_en', 'DESC']],
      });

      return res.status(200).json({
        ok: true,
        total: gimnasios.length,
        data: gimnasios,
      });
    } catch (error) {
      console.error('Error en SuperAdminController.listarGimnasios:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al listar los gimnasios.',
      });
    }
  },

  /**
   * Obtiene el detalle exhaustivo de un gimnasio específico.
   * GET /api/superadmin/gimnasios/:id
   */
  async obtenerDetalleGimnasio(req, res) {
    try {
      const { id } = req.params;

      const gimnasio = await Gimnasio.findByPk(id, {
        include: [
          {
            model: Usuario,
            as: 'usuarios',
            attributes: ['id', 'nombre', 'email', 'rol', 'cuenta_activa', 'creado_en'],
          },
          {
            model: Plan,
            as: 'planes',
          },
        ],
      });

      if (!gimnasio) {
        return res.status(404).json({
          ok: false,
          error: 'Gimnasio no encontrado.',
        });
      }

      // Conteos de negocio
      const [totalSocios, totalProductos, totalCortes] = await Promise.all([
        Socio.count({ where: { gimnasio_id: id } }),
        Producto.count({ where: { gimnasio_id: id } }),
        CorteCaja.count({ where: { gimnasio_id: id } }),
      ]);

      return res.status(200).json({
        ok: true,
        data: {
          ...gimnasio.toJSON(),
          metricas: {
            total_socios: totalSocios,
            total_productos: totalProductos,
            total_cortes_caja: totalCortes,
          },
        },
      });
    } catch (error) {
      console.error('Error en SuperAdminController.obtenerDetalleGimnasio:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al obtener detalle del gimnasio.',
      });
    }
  },

  // ===========================================================================
  // 3. ALTA DE CLIENTES ILIMITADOS (TRANSACCIÓN ATÓMICA + ACTIVACIÓN)
  // ===========================================================================

  /**
   * Crea un nuevo gimnasio con fecha de corte y despacha correo de activación al administrador.
   * POST /api/superadmin/gimnasios
   */
  async crearGimnasio(req, res) {
    const t = await sequelize.transaction();
    try {
      const nombreGimnasio = req.body.nombre_gimnasio || req.body.nombre;
      const { telefono } = req.body;
      const diasServicio = parseInt(req.body.dias_servicio || req.body.dias_iniciales_servicio || 30, 10);
      const nombreAdmin = req.body.nombre_admin;
      const emailAdmin = req.body.email_admin || req.body.email || req.body.correo;

      // 1. Validaciones básicas de entrada
      if (!nombreGimnasio || !nombreAdmin || !emailAdmin) {
        await t.rollback();
        return res.status(400).json({
          ok: false,
          error: 'Nombre del gimnasio, nombre del administrador y correo electrónico son obligatorios.',
        });
      }

      const emailFormateado = emailAdmin.toLowerCase().trim();

      // 2. Validar que el correo no esté registrado previamente
      const usuarioExistente = await Usuario.findOne({
        where: { email: emailFormateado },
        transaction: t,
      });

      if (usuarioExistente) {
        await t.rollback();
        return res.status(409).json({
          ok: false,
          error: 'El correo electrónico ya se encuentra registrado en la plataforma.',
        });
      }

      // 3. Calcular fecha de corte inicial
      const hoy = new Date().toISOString().split('T')[0];
      const fechaCorte = sumarDias(hoy, isNaN(diasServicio) || diasServicio <= 0 ? 30 : diasServicio);

      // 4. Crear el Gimnasio (Tenant)
      const nuevoGimnasio = await Gimnasio.create(
        {
          nombre: nombreGimnasio.trim(),
          telefono: telefono ? telefono.trim() : null,
          estado_saas: 'activo',
          fecha_corte: fechaCorte,
        },
        { transaction: t }
      );

      // 5. Crear el Usuario Administrador inactivo con token criptográfico y hash provisional
      const tokenActivacion = crypto.randomBytes(32).toString('hex');
      const hashProvisional = await bcrypt.hash(`PENDIENTE_${Date.now()}`, 10);

      const nuevoAdmin = await Usuario.create(
        {
          gimnasio_id: nuevoGimnasio.id,
          nombre: nombreAdmin.trim(),
          email: emailFormateado,
          password: hashProvisional,
          rol: 'admin',
          cuenta_activa: false,
          token_activacion: tokenActivacion,
        },
        { transaction: t }
      );

      await t.commit();

      // 6. Despachar correo de bienvenida y activación vía Resend
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      const enlaceActivacion = `${frontendUrl}/activar-cuenta?token=${tokenActivacion}`;

      try {
        await enviarCorreoActivacion({
          to: nuevoAdmin.email,
          nombre: nuevoAdmin.nombre,
          token: tokenActivacion,
        });
      } catch (mailError) {
        console.error('Error al enviar correo de bienvenida con Resend:', mailError);
      }

      return res.status(201).json({
        ok: true,
        mensaje: 'Gimnasio creado exitosamente. Se ha enviado un correo al administrador para activar su cuenta.',
        data: {
          gimnasio: nuevoGimnasio,
          administrador: {
            id: nuevoAdmin.id,
            nombre: nuevoAdmin.nombre,
            email: nuevoAdmin.email,
            rol: nuevoAdmin.rol,
            cuenta_activa: nuevoAdmin.cuenta_activa,
          },
        },
      });
    } catch (error) {
      await t.rollback();
      console.error('Error en SuperAdminController.crearGimnasio:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al dar de alta el gimnasio en el SaaS.',
      });
    }
  },

  /**
   * Actualiza los datos generales de un gimnasio y su administrador titular (Transacción atómica).
   * PUT /api/superadmin/gimnasios/:id
   */
  async actualizarGimnasio(req, res) {
    const t = await sequelize.transaction();
    try {
      const { id } = req.params;
      const { nombre, nombre_gimnasio, telefono, nombre_admin, email_admin, email } = req.body;

      // 1. Validar existencia del gimnasio
      const gimnasio = await Gimnasio.findByPk(id, { transaction: t });
      if (!gimnasio) {
        await t.rollback();
        return res.status(404).json({ ok: false, error: 'Gimnasio no encontrado.' });
      }

      // 2. Actualizar campos del Gimnasio
      const nombreFinal = (nombre || nombre_gimnasio || gimnasio.nombre)?.trim();
      await gimnasio.update(
        {
          nombre: nombreFinal,
          telefono: telefono !== undefined ? (telefono ? String(telefono).trim() : null) : gimnasio.telefono,
        },
        { transaction: t }
      );

      // 3. Localizar al usuario Administrador titular del gimnasio
      let admin = await Usuario.findOne({
        where: { gimnasio_id: id, rol: 'admin' },
        transaction: t,
      });

      if (admin) {
        const inputEmail = email_admin || email;
        const emailFinal = inputEmail ? inputEmail.trim().toLowerCase() : admin.email;
        const nombreAdminFinal = nombre_admin ? nombre_admin.trim() : admin.nombre;

        // 4. Validar colisión de correo si cambió
        if (emailFinal && emailFinal !== admin.email) {
          const correoExistente = await Usuario.findOne({
            where: {
              email: emailFinal,
              id: { [Op.ne]: admin.id },
            },
            transaction: t,
          });

          if (correoExistente) {
            await t.rollback();
            return res.status(400).json({
              ok: false,
              error: 'El correo electrónico ya está registrado por otro usuario en la plataforma.',
            });
          }
        }

        await admin.update(
          {
            nombre: nombreAdminFinal,
            email: emailFinal,
          },
          { transaction: t }
        );
      }

      // 5. Confirmar transacción
      await t.commit();

      return res.status(200).json({
        ok: true,
        mensaje: 'Gimnasio y datos del administrador actualizados correctamente.',
        data: {
          gimnasio: {
            id: gimnasio.id,
            nombre: gimnasio.nombre,
            telefono: gimnasio.telefono,
            estado_saas: gimnasio.estado_saas,
          },
          administrador: admin
            ? {
                id: admin.id,
                nombre: admin.nombre,
                email: admin.email,
              }
            : null,
        },
      });
    } catch (error) {
      await t.rollback();
      console.error('Error al actualizar gimnasio (SuperAdmin):', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al actualizar los datos del gimnasio.',
      });
    }
  },

  // ===========================================================================
  // 4. BLOQUEO INMEDIATO Y RENOVACIÓN RÁPIDA DE SUSCRIPCIÓN
  // ===========================================================================

  /**
   * Cambia el estado de un gimnasio ('activo' o 'suspendido') para bloqueo o desbloqueo inmediato.
   * PATCH /api/superadmin/gimnasios/:id/estado
   */
  async cambiarEstadoGimnasio(req, res) {
    try {
      const { id } = req.params;
      const rawEstado = req.body.estado_saas ?? req.body.estado ?? req.body.nuevo_estado ?? req.body.activo;

      if (rawEstado === undefined || rawEstado === null) {
        return res.status(400).json({
          ok: false,
          error: "Debe especificar el estado del gimnasio ('activo' o 'suspendido').",
        });
      }

      let estadoNormalizado;
      if (rawEstado === false || ['inactivo', 'desactivado', 'suspendido'].includes(String(rawEstado).toLowerCase().trim())) {
        estadoNormalizado = 'suspendido';
      } else if (rawEstado === true || ['activo', 'activado'].includes(String(rawEstado).toLowerCase().trim())) {
        estadoNormalizado = 'activo';
      } else {
        return res.status(400).json({
          ok: false,
          error: "Valor de estado no válido. Debe ser 'activo' o 'suspendido'.",
        });
      }

      const gimnasio = await Gimnasio.findByPk(id);

      if (!gimnasio) {
        return res.status(404).json({
          ok: false,
          error: 'Gimnasio no encontrado.',
        });
      }

      gimnasio.estado_saas = estadoNormalizado;
      await gimnasio.save();

      return res.status(200).json({
        ok: true,
        mensaje: `Estado del gimnasio ${gimnasio.nombre} actualizado a '${estadoNormalizado}'.`,
        data: gimnasio,
      });
    } catch (error) {
      console.error('Error en SuperAdminController.cambiarEstadoGimnasio:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al cambiar estado del gimnasio.',
      });
    }
  },

  /**
   * Renueva o extiende la suscripción SaaS del gimnasio sumando días.
   * POST /api/superadmin/gimnasios/:id/renovar
   */
  async renovarSuscripcionGimnasio(req, res) {
    try {
      const { id } = req.params;
      const { dias = 30 } = req.body;

      const cantidadDias = parseInt(dias, 10);
      if (isNaN(cantidadDias) || cantidadDias <= 0) {
        return res.status(400).json({
          ok: false,
          error: 'La cantidad de días a renovar debe ser un número entero mayor a 0.',
        });
      }

      const gimnasio = await Gimnasio.findByPk(id);

      if (!gimnasio) {
        return res.status(404).json({
          ok: false,
          error: 'Gimnasio no encontrado.',
        });
      }

      const hoy = new Date().toISOString().split('T')[0];

      // Regla de negocio de fecha:
      // Si la fecha de corte es menor a hoy (cuenta vencida/suspendida): HOY + días.
      // Si la fecha de corte es mayor o igual a hoy (pago anticipado): fecha_corte actual + días.
      let nuevaFecha;
      if (!gimnasio.fecha_corte || gimnasio.fecha_corte < hoy) {
        nuevaFecha = sumarDias(hoy, cantidadDias);
      } else {
        nuevaFecha = sumarDias(gimnasio.fecha_corte, cantidadDias);
      }

      gimnasio.fecha_corte = nuevaFecha;
      gimnasio.estado_saas = 'activo';
      await gimnasio.save();

      return res.status(200).json({
        ok: true,
        mensaje: 'Suscripción renovada exitosamente.',
        fecha_corte: nuevaFecha,
        estado_saas: 'activo',
        data: gimnasio,
      });
    } catch (error) {
      console.error('Error en SuperAdminController.renovarSuscripcionGimnasio:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al renovar la suscripción del gimnasio.',
      });
    }
  },
};

module.exports = SuperAdminController;
