const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const {
  Plan,
  Producto,
  Socio,
  CorteCaja,
  Venta,
  Usuario,
  Gimnasio,
} = require('../models');
const { resend, enviarCorreoActivacion } = require('../config/mailer');

const AdminController = {
  // ===========================================================================
  // 1. GESTIÓN DE PLANES Y MEMBRESÍAS
  // ===========================================================================

  /**
   * Lista todos los planes del gimnasio.
   * GET /api/admin/planes
   */
  async obtenerPlanes(req, res) {
    try {
      const planes = await Plan.findAll({
        where: { gimnasio_id: req.gimnasio_id },
        order: [['dias_duracion', 'ASC'], ['nombre', 'ASC']],
      });

      return res.status(200).json({
        ok: true,
        data: planes,
      });
    } catch (error) {
      console.error('Error en obtenerPlanes:', error);
      return res.status(500).json({ ok: false, error: 'Error al listar planes.' });
    }
  },

  /**
   * Crea un nuevo plan.
   * POST /api/admin/planes
   */
  async crearPlan(req, res) {
    try {
      const { nombre, dias_duracion, precio } = req.body;

      if (!nombre || !dias_duracion || precio === undefined) {
        return res.status(400).json({
          ok: false,
          error: 'Nombre, días de duración y precio son campos requeridos.',
        });
      }

      const nuevoPlan = await Plan.create({
        gimnasio_id: req.gimnasio_id,
        nombre: nombre.trim(),
        dias_duracion: parseInt(dias_duracion, 10),
        precio: parseFloat(precio),
        activo: true,
      });

      return res.status(201).json({
        ok: true,
        mensaje: 'Plan creado exitosamente.',
        data: nuevoPlan,
      });
    } catch (error) {
      console.error('Error en crearPlan:', error);
      return res.status(500).json({ ok: false, error: 'Error al registrar el plan.' });
    }
  },

  /**
   * Actualiza los datos o precio de un plan.
   * PUT /api/admin/planes/:id
   */
  async actualizarPlan(req, res) {
    try {
      const { id } = req.params;
      const { nombre, dias_duracion, precio } = req.body;

      const plan = await Plan.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!plan) {
        return res.status(404).json({ ok: false, error: 'Plan no encontrado.' });
      }

      if (nombre !== undefined) plan.nombre = nombre.trim();
      if (dias_duracion !== undefined) plan.dias_duracion = parseInt(dias_duracion, 10);
      if (precio !== undefined) plan.precio = parseFloat(precio);

      await plan.save();

      return res.status(200).json({
        ok: true,
        mensaje: 'Plan actualizado correctamente.',
        data: plan,
      });
    } catch (error) {
      console.error('Error en actualizarPlan:', error);
      return res.status(500).json({ ok: false, error: 'Error al actualizar el plan.' });
    }
  },

  /**
   * Activa o desactiva un plan.
   * PATCH /api/admin/planes/:id/estado
   */
  async cambiarEstadoPlan(req, res) {
    try {
      const { id } = req.params;
      const { activo } = req.body;

      if (activo === undefined) {
        return res.status(400).json({
          ok: false,
          error: 'Debe especificar el campo booleano activo.',
        });
      }

      const plan = await Plan.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!plan) {
        return res.status(404).json({ ok: false, error: 'Plan no encontrado.' });
      }

      plan.activo = Boolean(activo);
      await plan.save();

      return res.status(200).json({
        ok: true,
        mensaje: `Plan ${plan.activo ? 'activado' : 'desactivado'} con éxito.`,
        data: plan,
      });
    } catch (error) {
      console.error('Error en cambiarEstadoPlan:', error);
      return res.status(500).json({ ok: false, error: 'Error al cambiar estado del plan.' });
    }
  },

  /**
   * Elimina un plan definitivamente de la base de datos.
   * DELETE /api/admin/planes/:id
   */
  async eliminarPlan(req, res) {
    try {
      const { id } = req.params;

      const plan = await Plan.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!plan) {
        return res.status(404).json({ ok: false, error: 'Plan no encontrado.' });
      }

      await plan.destroy();

      return res.status(200).json({
        ok: true,
        mensaje: 'Plan eliminado exitosamente.',
      });
    } catch (error) {
      console.error('Error en eliminarPlan:', error);
      return res.status(500).json({ ok: false, error: 'Error al eliminar el plan.' });
    }
  },

  // ===========================================================================
  // 2. GESTIÓN DE PRODUCTOS E INVENTARIO
  // ===========================================================================

  /**
   * Lista todos los productos del inventario.
   * GET /api/admin/productos
   */
  async obtenerProductos(req, res) {
    try {
      const productos = await Producto.findAll({
        where: { gimnasio_id: req.gimnasio_id },
        order: [['nombre', 'ASC']],
      });

      return res.status(200).json({
        ok: true,
        data: productos,
      });
    } catch (error) {
      console.error('Error en obtenerProductos:', error);
      return res.status(500).json({ ok: false, error: 'Error al listar productos.' });
    }
  },

  /**
   * Da de alta un nuevo producto.
   * POST /api/admin/productos
   */
  async crearProducto(req, res) {
    try {
      const { nombre, precio, stock = 0 } = req.body;

      if (!nombre || precio === undefined) {
        return res.status(400).json({
          ok: false,
          error: 'Nombre y precio son obligatorios.',
        });
      }

      const nuevoProducto = await Producto.create({
        gimnasio_id: req.gimnasio_id,
        nombre: nombre.trim(),
        precio: parseFloat(precio),
        stock: parseInt(stock, 10) || 0,
        activo: true,
      });

      return res.status(201).json({
        ok: true,
        mensaje: 'Producto agregado al inventario exitosamente.',
        data: nuevoProducto,
      });
    } catch (error) {
      console.error('Error en crearProducto:', error);
      return res.status(500).json({ ok: false, error: 'Error al registrar el producto.' });
    }
  },

  /**
   * Edita datos o reabastece stock de un producto.
   * PUT /api/admin/productos/:id
   */
  async actualizarProducto(req, res) {
    try {
      const { id } = req.params;
      const { nombre, precio, stock } = req.body;

      const producto = await Producto.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!producto) {
        return res.status(404).json({ ok: false, error: 'Producto no encontrado.' });
      }

      if (nombre !== undefined) producto.nombre = nombre.trim();
      if (precio !== undefined) producto.precio = parseFloat(precio);
      if (stock !== undefined) producto.stock = parseInt(stock, 10);

      await producto.save();

      return res.status(200).json({
        ok: true,
        mensaje: 'Producto e inventario actualizados con éxito.',
        data: producto,
      });
    } catch (error) {
      console.error('Error en actualizarProducto:', error);
      return res.status(500).json({ ok: false, error: 'Error al actualizar el producto.' });
    }
  },

  /**
   * Activa o desactiva un producto del catálogo de venta.
   * PATCH /api/admin/productos/:id/estado
   */
  async cambiarEstadoProducto(req, res) {
    try {
      const { id } = req.params;
      const { activo } = req.body;

      if (activo === undefined) {
        return res.status(400).json({
          ok: false,
          error: 'Debe especificar el campo booleano activo.',
        });
      }

      const producto = await Producto.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!producto) {
        return res.status(404).json({ ok: false, error: 'Producto no encontrado.' });
      }

      producto.activo = Boolean(activo);
      await producto.save();

      return res.status(200).json({
        ok: true,
        mensaje: `Producto ${producto.activo ? 'activado' : 'desactivado'} con éxito.`,
        data: producto,
      });
    } catch (error) {
      console.error('Error en cambiarEstadoProducto:', error);
      return res.status(500).json({ ok: false, error: 'Error al cambiar estado del producto.' });
    }
  },

  /**
   * Elimina un producto definitivamente del inventario.
   * DELETE /api/admin/productos/:id
   */
  async eliminarProducto(req, res) {
    try {
      const { id } = req.params;

      const producto = await Producto.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!producto) {
        return res.status(404).json({ ok: false, error: 'Producto no encontrado.' });
      }

      await producto.destroy();

      return res.status(200).json({
        ok: true,
        mensaje: 'Producto eliminado exitosamente del inventario.',
      });
    } catch (error) {
      console.error('Error en eliminarProducto:', error);
      return res.status(500).json({ ok: false, error: 'Error al eliminar el producto.' });
    }
  },

  // ===========================================================================
  // 3. CONTROL Y BAJA DE SOCIOS
  // ===========================================================================

  /**
   * Lista general de socios con filtro opcional por estado y búsqueda.
   * GET /api/admin/socios
   */
  async obtenerSocios(req, res) {
    try {
      const { estado, q } = req.query;
      const whereCondition = { gimnasio_id: req.gimnasio_id };

      if (estado) {
        whereCondition.estado = estado;
      }

      if (q) {
        whereCondition[Op.or] = [
          { nombre: { [Op.iLike]: `%${q}%` } },
          { telefono: { [Op.iLike]: `%${q}%` } },
          { token_qr: { [Op.eq]: q } },
        ];
      }

      const socios = await Socio.findAll({
        where: whereCondition,
        order: [['nombre', 'ASC']],
      });

      const hoy = new Date().toISOString().split('T')[0];
      const sociosConEstado = socios.map((socio) => {
        const vigente = Boolean(socio.fecha_vencimiento && socio.fecha_vencimiento >= hoy);
        return {
          ...socio.toJSON(),
          vigente,
        };
      });

      return res.status(200).json({
        ok: true,
        total: socios.length,
        data: sociosConEstado,
      });
    } catch (error) {
      console.error('Error en obtenerSocios:', error);
      return res.status(500).json({ ok: false, error: 'Error al listar socios.' });
    }
  },

  /**
   * Da de baja a un socio (Operación exclusiva de Administrador).
   * PATCH /api/admin/socios/:id/baja
   */
  async darDeBajaSocio(req, res) {
    try {
      const { id } = req.params;

      const socio = await Socio.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
      });

      if (!socio) {
        return res.status(404).json({ ok: false, error: 'Socio no encontrado.' });
      }

      socio.estado = 'baja';
      await socio.save();

      return res.status(200).json({
        ok: true,
        mensaje: `El socio ${socio.nombre} ha sido dado de baja exitosamente.`,
        data: socio,
      });
    } catch (error) {
      console.error('Error en darDeBajaSocio:', error);
      return res.status(500).json({ ok: false, error: 'Error al procesar la baja del socio.' });
    }
  },

  // ===========================================================================
  // 4. CAJA E HISTORIAL DE CORTES
  // ===========================================================================

  /**
   * Lista el historial congelado de cortes de caja con filtro opcional por fechas.
   * GET /api/admin/cortes
   */
  async obtenerHistorialCortes(req, res) {
    try {
      const { fecha_inicio, fecha_fin } = req.query;
      const whereCondition = { gimnasio_id: req.gimnasio_id };

      if (fecha_inicio && fecha_fin) {
        whereCondition.creado_en = {
          [Op.between]: [new Date(fecha_inicio), new Date(fecha_fin + 'T23:59:59.999Z')],
        };
      }

      const cortes = await CorteCaja.findAll({
        where: whereCondition,
        order: [['creado_en', 'DESC']],
      });

      return res.status(200).json({
        ok: true,
        total: cortes.length,
        data: cortes,
      });
    } catch (error) {
      console.error('Error en obtenerHistorialCortes:', error);
      return res.status(500).json({ ok: false, error: 'Error al obtener historial de cortes.' });
    }
  },

  /**
   * Detalle de un corte específico incluyendo sus ventas asociadas.
   * GET /api/admin/cortes/:id
   */
  async obtenerDetalleCorte(req, res) {
    try {
      const { id } = req.params;

      const corte = await CorteCaja.findOne({
        where: { id, gimnasio_id: req.gimnasio_id },
        include: [
          {
            model: Venta,
            as: 'ventas',
            order: [['creado_en', 'ASC']],
          },
        ],
      });

      if (!corte) {
        return res.status(404).json({ ok: false, error: 'Corte de caja no encontrado.' });
      }

      return res.status(200).json({
        ok: true,
        data: corte,
      });
    } catch (error) {
      console.error('Error en obtenerDetalleCorte:', error);
      return res.status(500).json({ ok: false, error: 'Error al obtener el detalle del corte.' });
    }
  },

  /**
   * Resumen y Métricas en Tiempo Real para el Dashboard del Administrador.
   * GET /api/admin/dashboard
   */
  async obtenerDashboard(req, res) {
    try {
      const gimnasioId = req.gimnasio_id;

      // 1. Ventas abiertas del turno actual (corte_id IS NULL)
      const ventasAbiertas = await Venta.findAll({
        where: {
          gimnasio_id: gimnasioId,
          corte_id: null,
        },
      });

      let totalEfectivoAbierto = 0;
      let totalTransferenciaAbierto = 0;
      let totalGeneralAbierto = 0;

      ventasAbiertas.forEach((v) => {
        const monto = parseFloat(v.monto);
        totalGeneralAbierto += monto;
        if (v.metodo_pago === 'efectivo') {
          totalEfectivoAbierto += monto;
        } else if (v.metodo_pago === 'transferencia') {
          totalTransferenciaAbierto += monto;
        }
      });

      // 2. Conteo de socios activos y vigentes
      const totalSocios = await Socio.count({
        where: { gimnasio_id: gimnasioId, estado: 'activo' },
      });

      const hoy = new Date().toISOString().split('T')[0];
      const sociosVigentes = await Socio.count({
        where: {
          gimnasio_id: gimnasioId,
          estado: 'activo',
          fecha_vencimiento: { [Op.gte]: hoy },
        },
      });

      // 3. Productos con bajo inventario (stock <= 5)
      const productosBajoStock = await Producto.findAll({
        where: {
          gimnasio_id: gimnasioId,
          activo: true,
          stock: { [Op.lte]: 5 },
        },
        order: [['stock', 'ASC']],
      });

      // 4. Últimos cortes realizados
      const ultimosCortes = await CorteCaja.findAll({
        where: { gimnasio_id: gimnasioId },
        limit: 5,
        order: [['creado_en', 'DESC']],
      });

      return res.status(200).json({
        ok: true,
        data: {
          turno_actual: {
            ventas_abiertas_count: ventasAbiertas.length,
            total_efectivo: totalEfectivoAbierto,
            total_transferencia: totalTransferenciaAbierto,
            total_general: totalGeneralAbierto,
          },
          socios: {
            total_activos: totalSocios,
            vigentes: sociosVigentes,
            vencidos: totalSocios - sociosVigentes,
          },
          inventario: {
            productos_bajo_stock: productosBajoStock,
          },
          ultimos_cortes: ultimosCortes,
        },
      });
    } catch (error) {
      console.error('Error en obtenerDashboard:', error);
      return res.status(500).json({ ok: false, error: 'Error al generar datos del dashboard.' });
    }
  },

  // ===========================================================================
  // 5. ALTA Y GESTIÓN DE RECEPCIONISTAS (CRUD COMPLETO)
  // ===========================================================================

  /**
   * Registra un nuevo recepcionista y despacha correo de activación con Resend.
   * POST /api/admin/recepcionistas
   */
  async crearRecepcionista(req, res) {
    try {
      const { nombre } = req.body;
      const inputEmail = req.body.email || req.body.correo;

      if (!nombre || !inputEmail) {
        return res.status(400).json({
          ok: false,
          error: 'Nombre y correo electrónico del recepcionista son obligatorios.',
        });
      }

      const emailFormateado = inputEmail.toLowerCase().trim();

      // 1. Validar que el correo no esté registrado previamente
      const usuarioExistente = await Usuario.findOne({
        where: { email: emailFormateado },
      });

      if (usuarioExistente) {
        return res.status(409).json({
          ok: false,
          error: 'El correo electrónico ya se encuentra registrado en el sistema.',
        });
      }

      // 2. Generar token criptográfico de activación y hash provisional
      const tokenActivacion = crypto.randomBytes(32).toString('hex');
      const hashProvisional = await bcrypt.hash(`PENDIENTE_${Date.now()}`, 10);

      // 3. Crear usuario recepcionista inactivo
      const nuevoRecepcionista = await Usuario.create({
        gimnasio_id: req.gimnasio_id,
        nombre: nombre.trim(),
        email: emailFormateado,
        password: hashProvisional,
        rol: 'recepcion',
        cuenta_activa: false,
        token_activacion: tokenActivacion,
      });

      // 4. Enviar correo de activación con Resend
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      const enlaceActivacion = `${frontendUrl}/activar-cuenta?token=${tokenActivacion}`;

      try {
        await enviarCorreoActivacion({
          to: nuevoRecepcionista.email,
          nombre: nuevoRecepcionista.nombre,
          token: tokenActivacion,
        });
      } catch (mailError) {
        console.error('Error al enviar correo al recepcionista con Resend:', mailError);
      }

      return res.status(201).json({
        ok: true,
        mensaje: 'Recepcionista registrado exitosamente. Se ha enviado un correo para la activación de su cuenta.',
        data: {
          id: nuevoRecepcionista.id,
          nombre: nuevoRecepcionista.nombre,
          email: nuevoRecepcionista.email,
          rol: nuevoRecepcionista.rol,
          cuenta_activa: nuevoRecepcionista.cuenta_activa,
          enlace_activacion: enlaceActivacion,
        },
      });
    } catch (error) {
      console.error('Error en crearRecepcionista:', error);
      return res.status(500).json({ ok: false, error: 'Error al registrar al recepcionista.' });
    }
  },

  /**
   * Lista todos los recepcionistas pertenecientes al gimnasio en sesión.
   * GET /api/admin/recepcionistas
   */
  async listarRecepcionistas(req, res) {
    try {
      const recepcionistas = await Usuario.findAll({
        where: {
          gimnasio_id: req.gimnasio_id,
          rol: 'recepcion',
        },
        attributes: ['id', 'nombre', 'email', 'rol', 'cuenta_activa', 'creado_en'],
        order: [['nombre', 'ASC']],
      });

      return res.status(200).json({
        ok: true,
        total: recepcionistas.length,
        data: recepcionistas,
      });
    } catch (error) {
      console.error('Error en listarRecepcionistas:', error);
      return res.status(500).json({ ok: false, error: 'Error al listar recepcionistas.' });
    }
  },

  /**
   * Edita los datos (nombre, email) de un recepcionista.
   * PUT /api/admin/recepcionistas/:id
   */
  async actualizarRecepcionista(req, res) {
    try {
      const { id } = req.params;
      const { nombre } = req.body;
      const inputEmail = req.body.email || req.body.correo;

      const recepcionista = await Usuario.findOne({
        where: {
          id,
          gimnasio_id: req.gimnasio_id,
          rol: 'recepcion',
        },
      });

      if (!recepcionista) {
        return res.status(404).json({
          ok: false,
          error: 'Recepcionista no encontrado en este gimnasio.',
        });
      }

      if (inputEmail && inputEmail.toLowerCase().trim() !== recepcionista.email) {
        const emailNuevo = inputEmail.toLowerCase().trim();
        const emailOcupado = await Usuario.findOne({
          where: {
            email: emailNuevo,
            id: { [Op.ne]: id },
          },
        });

        if (emailOcupado) {
          return res.status(409).json({
            ok: false,
            error: 'El correo electrónico ya se encuentra registrado por otro usuario.',
          });
        }

        recepcionista.email = emailNuevo;
      }

      if (nombre !== undefined && nombre.trim() !== '') {
        recepcionista.nombre = nombre.trim();
      }

      await recepcionista.save();

      return res.status(200).json({
        ok: true,
        mensaje: 'Datos del recepcionista actualizados correctamente.',
        data: {
          id: recepcionista.id,
          nombre: recepcionista.nombre,
          email: recepcionista.email,
          rol: recepcionista.rol,
          cuenta_activa: recepcionista.cuenta_activa,
          creado_en: recepcionista.creado_en,
        },
      });
    } catch (error) {
      console.error('Error en actualizarRecepcionista:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al actualizar datos del recepcionista.',
      });
    }
  },

  /**
   * Elimina un recepcionista del gimnasio.
   * DELETE /api/admin/recepcionistas/:id
   */
  async eliminarRecepcionista(req, res) {
    try {
      const { id } = req.params;

      const recepcionista = await Usuario.findOne({
        where: {
          id,
          gimnasio_id: req.gimnasio_id,
          rol: 'recepcion',
        },
      });

      if (!recepcionista) {
        return res.status(404).json({
          ok: false,
          error: 'Recepcionista no encontrado en este gimnasio.',
        });
      }

      const nombreEliminado = recepcionista.nombre;
      await recepcionista.destroy();

      return res.status(200).json({
        ok: true,
        mensaje: `Recepcionista ${nombreEliminado} eliminado exitosamente del sistema.`,
      });
    } catch (error) {
      console.error('Error en eliminarRecepcionista:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al eliminar el recepcionista.',
      });
    }
  },

  /**
   * Activa o desactiva el acceso de un recepcionista.
   * PATCH /api/admin/recepcionistas/:id/estado
   */
  async cambiarEstadoRecepcionista(req, res) {
    try {
      const { id } = req.params;
      const { cuenta_activa } = req.body;

      if (cuenta_activa === undefined) {
        return res.status(400).json({
          ok: false,
          error: 'Debe especificar el campo booleano cuenta_activa.',
        });
      }

      const recepcionista = await Usuario.findOne({
        where: {
          id,
          gimnasio_id: req.gimnasio_id,
          rol: 'recepcion',
        },
      });

      if (!recepcionista) {
        return res.status(404).json({ ok: false, error: 'Recepcionista no encontrado en este gimnasio.' });
      }

      recepcionista.cuenta_activa = Boolean(cuenta_activa);
      await recepcionista.save();

      return res.status(200).json({
        ok: true,
        mensaje: `Acceso del recepcionista ${recepcionista.nombre} ${recepcionista.cuenta_activa ? 'activado' : 'desactivado'} con éxito.`,
        data: {
          id: recepcionista.id,
          nombre: recepcionista.nombre,
          email: recepcionista.email,
          rol: recepcionista.rol,
          cuenta_activa: recepcionista.cuenta_activa,
        },
      });
    } catch (error) {
      console.error('Error en cambiarEstadoRecepcionista:', error);
      return res.status(500).json({ ok: false, error: 'Error al modificar estado del recepcionista.' });
    }
  },
};

// Aliases para compatibilidad
AdminController.listarPlanes = AdminController.obtenerPlanes;
AdminController.listarProductos = AdminController.obtenerProductos;
AdminController.listarSocios = AdminController.obtenerSocios;
AdminController.listarCortes = AdminController.obtenerHistorialCortes;
AdminController.detalleCorte = AdminController.obtenerDetalleCorte;
AdminController.dashboard = AdminController.obtenerDashboard;

module.exports = AdminController;
