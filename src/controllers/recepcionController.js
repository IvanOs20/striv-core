const crypto = require('crypto');
const { Op } = require('sequelize');
const {
  sequelize,
  Plan,
  Producto,
  Socio,
  CorteCaja,
  Venta,
} = require('../models');

/**
 * Helper para sumar días a una fecha en formato YYYY-MM-DD.
 */
function sumarDias(fechaBase, dias) {
  const fecha = new Date(fechaBase);
  fecha.setDate(fecha.getDate() + dias);
  return fecha.toISOString().split('T')[0];
}

/**
 * Helper para calcular días restantes entre hoy y una fecha de vencimiento.
 */
function calcularDiasRestantes(fechaVencimiento) {
  if (!fechaVencimiento) return 0;
  const hoy = new Date(new Date().toISOString().split('T')[0]);
  const venc = new Date(fechaVencimiento);
  const diffTiempo = venc - hoy;
  const diffDias = Math.ceil(diffTiempo / (1000 * 60 * 60 * 24));
  return diffDias >= 0 ? diffDias : 0;
}

const RecepcionController = {
  // ===========================================================================
  // 1. CATÁLOGOS RÁPIDOS PARA MOSTRADOR
  // ===========================================================================

  /**
   * Obtiene planes activos y productos con stock disponible para botones rápidos.
   * GET /api/recepcion/catalogos
   */
  async obtenerCatalogos(req, res) {
    try {
      const gimnasioId = req.gimnasio_id;

      const [planes, productos] = await Promise.all([
        Plan.findAll({
          where: { gimnasio_id: gimnasioId, activo: true },
          order: [['dias_duracion', 'ASC']],
        }),
        Producto.findAll({
          where: {
            gimnasio_id: gimnasioId,
            activo: true,
            stock: { [Op.gt]: 0 },
          },
          order: [['nombre', 'ASC']],
        }),
      ]);

      return res.status(200).json({
        ok: true,
        data: {
          planes,
          productos,
        },
      });
    } catch (error) {
      console.error('Error en obtenerCatalogos:', error);
      return res.status(500).json({ ok: false, error: 'Error al cargar catálogos de mostrador.' });
    }
  },

  // ===========================================================================
  // 2. VALIDACIÓN Y CHECK-IN DE SOCIOS
  // ===========================================================================

  /**
   * Búsqueda rápida de socio por nombre, teléfono o escaneo de código QR.
   * GET /api/recepcion/socios/buscar?q=...
   */
  async buscarSocio(req, res) {
    try {
      const { q } = req.query;
      const gimnasioId = req.gimnasio_id;

      if (!q || q.trim() === '') {
        return res.status(400).json({
          ok: false,
          error: 'Debe ingresar un término de búsqueda o escanear un código QR.',
        });
      }

      let queryTerm = q.trim();

      // Si el término contiene diagonales (URL de carnet digital o ruta relativa), extraer el token final
      if (queryTerm.includes('/')) {
        const segmentos = queryTerm.split('/').filter(Boolean);
        queryTerm = segmentos[segmentos.length - 1].trim();
      }

      const socios = await Socio.findAll({
        where: {
          gimnasio_id: gimnasioId,
          [Op.or]: [
            { token_qr: { [Op.eq]: queryTerm } },
            { nombre: { [Op.iLike]: `%${queryTerm}%` } },
            { telefono: { [Op.iLike]: `%${queryTerm}%` } },
          ],
        },
      });

      const hoy = new Date().toISOString().split('T')[0];
      const clientUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173';

      const resultados = socios.map((s) => {
        const estaVigente = Boolean(
          s.estado === 'activo' && s.fecha_vencimiento && s.fecha_vencimiento >= hoy
        );
        const diasRestantes = calcularDiasRestantes(s.fecha_vencimiento);

        return {
          id: s.id,
          nombre: s.nombre,
          telefono: s.telefono,
          token_qr: s.token_qr,
          fecha_vencimiento: s.fecha_vencimiento,
          estado: s.estado,
          esta_vigente: estaVigente,
          dias_restantes: estaVigente ? diasRestantes : 0,
          carnet_url: `${clientUrl}/socio/${s.token_qr}`,
        };
      });

      return res.status(200).json({
        ok: true,
        total: resultados.length,
        data: resultados,
      });
    } catch (error) {
      console.error('Error en buscarSocio:', error);
      return res.status(500).json({ ok: false, error: 'Error al buscar socios.' });
    }
  },

  // ===========================================================================
  // 3. OPERACIONES DE COBRO EN MOSTRADOR
  // ===========================================================================

  /**
   * Registra un nuevo socio y cobra su membresía inicial.
   * POST /api/recepcion/socios/nuevo
   */
  async registrarNuevoSocio(req, res) {
    const t = await sequelize.transaction();
    try {
      const { nombre, telefono, plan_id, metodo_pago = 'efectivo', monto_personalizado } = req.body;
      const gimnasioId = req.gimnasio_id;

      if (!nombre || !plan_id) {
        await t.rollback();
        return res.status(400).json({
          ok: false,
          error: 'Nombre del socio y plan_id son obligatorios.',
        });
      }

      // 1. Validar plan
      const plan = await Plan.findOne({
        where: { id: plan_id, gimnasio_id: gimnasioId, activo: true },
        transaction: t,
      });

      if (!plan) {
        await t.rollback();
        return res.status(404).json({ ok: false, error: 'Plan seleccionado no válido o inactivo.' });
      }

      // 2. Sanitizar teléfono (solo dígitos)
      const telefonoLimpio = telefono ? String(telefono).replace(/\D/g, '') : null;

      // 3. Blindaje anti-duplicados: Validar si el teléfono ya existe en este gimnasio
      if (telefonoLimpio && telefonoLimpio.length > 0) {
        const socioExistente = await Socio.findOne({
          where: {
            gimnasio_id: gimnasioId,
            telefono: telefonoLimpio,
          },
          transaction: t,
        });

        if (socioExistente) {
          await t.rollback();
          return res.status(409).json({
            ok: false,
            codigo: 'SOCIO_YA_EXISTE',
            error: 'Este número de teléfono ya está registrado en este gimnasio.',
            data: {
              socio_existente: {
                id: socioExistente.id,
                nombre: socioExistente.nombre,
                telefono: socioExistente.telefono,
                fecha_vencimiento: socioExistente.fecha_vencimiento,
                estado: socioExistente.estado,
                token_qr: socioExistente.token_qr,
              },
            },
          });
        }
      }

      // 4. Generar token QR único
      const tokenQr = crypto.randomBytes(16).toString('hex');
      const hoy = new Date().toISOString().split('T')[0];
      const fechaVencimiento = sumarDias(hoy, plan.dias_duracion);

      // 5. Crear socio
      const nuevoSocio = await Socio.create(
        {
          gimnasio_id: gimnasioId,
          nombre: nombre.trim(),
          telefono: telefonoLimpio && telefonoLimpio.length > 0 ? telefonoLimpio : null,
          token_qr: tokenQr,
          fecha_vencimiento: fechaVencimiento,
          estado: 'activo',
        },
        { transaction: t }
      );

      // 6. Registrar venta abierta vinculando socio_id y usuario_id
      const montoVenta = monto_personalizado !== undefined ? parseFloat(monto_personalizado) : parseFloat(plan.precio);
      const nuevaVenta = await Venta.create(
        {
          gimnasio_id: gimnasioId,
          socio_id: nuevoSocio.id,
          usuario_id: req.usuario_id || req.usuario?.id || null,
          corte_id: null,
          tipo: 'membresia',
          concepto: `Inscripción y Membresía: ${plan.nombre} - ${nuevoSocio.nombre}`,
          monto: montoVenta,
          metodo_pago: metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo',
        },
        { transaction: t }
      );

      await t.commit();

      const clientUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173';

      return res.status(201).json({
        ok: true,
        mensaje: 'Socio registrado y membresía cobrada exitosamente.',
        data: {
          socio: {
            id: nuevoSocio.id,
            nombre: nuevoSocio.nombre,
            telefono: nuevoSocio.telefono,
            token_qr: nuevoSocio.token_qr,
            fecha_vencimiento: nuevoSocio.fecha_vencimiento,
            estado: nuevoSocio.estado,
            carnet_url: `${clientUrl}/socio/${nuevoSocio.token_qr}`,
          },
          venta: nuevaVenta,
        },
      });
    } catch (error) {
      await t.rollback();
      console.error('Error en registrarNuevoSocio:', error);
      return res.status(500).json({ ok: false, error: 'Error al registrar nuevo socio.' });
    }
  },

  /**
   * Renueva la membresía completa de un socio existente.
   * POST /api/recepcion/socios/:id/renovar
   */
  async renovarMembresia(req, res) {
    const t = await sequelize.transaction();
    try {
      const { id } = req.params;
      const { plan_id, metodo_pago = 'efectivo', monto_personalizado } = req.body;
      const gimnasioId = req.gimnasio_id;

      if (!plan_id) {
        await t.rollback();
        return res.status(400).json({ ok: false, error: 'plan_id es obligatorio para renovar.' });
      }

      if (metodo_pago && !['efectivo', 'transferencia'].includes(metodo_pago)) {
        await t.rollback();
        return res.status(400).json({
          ok: false,
          error: 'Método de pago no válido. Debe ser efectivo o transferencia.',
        });
      }

      const [socio, plan] = await Promise.all([
        Socio.findOne({
          where: { id, gimnasio_id: gimnasioId },
          transaction: t,
        }),
        Plan.findOne({
          where: { id: plan_id, gimnasio_id: gimnasioId, activo: true },
          transaction: t,
        }),
      ]);

      if (!socio) {
        await t.rollback();
        return res.status(404).json({ ok: false, error: 'Socio no encontrado en este gimnasio.' });
      }

      if (!plan) {
        await t.rollback();
        return res.status(404).json({ ok: false, error: 'Plan seleccionado no válido o inactivo.' });
      }

      const hoy = new Date().toISOString().split('T')[0];
      const fechaAnterior = socio.fecha_vencimiento;

      // Lógica de Recálculo de Fechas:
      // Caso A: Si socio vencido o sin vigencia (< hoy) -> arranca hoy + días del plan
      // Caso B: Si socio renueva anticipadamente (>= hoy) -> suma a su fecha de vencimiento previa
      const fechaBase =
        socio.fecha_vencimiento && socio.fecha_vencimiento >= hoy
          ? socio.fecha_vencimiento
          : hoy;

      const nuevaFechaVencimiento = sumarDias(fechaBase, plan.dias_duracion);

      socio.fecha_vencimiento = nuevaFechaVencimiento;
      socio.estado = 'activo';
      await socio.save({ transaction: t });

      const montoVenta = monto_personalizado !== undefined ? parseFloat(monto_personalizado) : parseFloat(plan.precio);
      const venta = await Venta.create(
        {
          gimnasio_id: gimnasioId,
          socio_id: socio.id,
          usuario_id: req.usuario_id || req.usuario?.id || null,
          corte_id: null,
          tipo: 'membresia',
          concepto: `Renovación Membresía: ${plan.nombre} - ${socio.nombre}`,
          monto: montoVenta,
          metodo_pago: metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo',
        },
        { transaction: t }
      );

      await t.commit();

      const clientUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || 'http://localhost:5173';

      return res.status(200).json({
        ok: true,
        mensaje: `Membresía renovada con éxito. Vigencia extendida hasta el ${nuevaFechaVencimiento}.`,
        data: {
          socio: {
            id: socio.id,
            nombre: socio.nombre,
            telefono: socio.telefono,
            token_qr: socio.token_qr,
            fecha_vencimiento_anterior: fechaAnterior,
            fecha_vencimiento: socio.fecha_vencimiento,
            dias_agregados: plan.dias_duracion,
            estado: socio.estado,
            esta_vigente: true,
            carnet_url: `${clientUrl}/socio/${socio.token_qr}`,
          },
          venta,
        },
      });
    } catch (error) {
      await t.rollback();
      console.error('Error en renovarMembresia:', error);
      return res.status(500).json({ ok: false, error: 'Error al renovar membresía.' });
    }
  },

  /**
   * Cobro de visita diaria a un socio vencido (sin modificar su fecha de vencimiento).
   * POST /api/recepcion/socios/:id/visita
   */
  async cobrarVisitaSocio(req, res) {
    try {
      const { id } = req.params;
      const { monto, metodo_pago = 'efectivo' } = req.body;
      const gimnasioId = req.gimnasio_id;

      if (monto === undefined) {
        return res.status(400).json({ ok: false, error: 'Monto de la visita es obligatorio.' });
      }

      const socio = await Socio.findOne({
        where: { id, gimnasio_id: gimnasioId },
      });

      if (!socio) {
        return res.status(404).json({ ok: false, error: 'Socio no encontrado.' });
      }

      const venta = await Venta.create({
        gimnasio_id: gimnasioId,
        socio_id: socio.id,
        usuario_id: req.usuario_id || req.usuario?.id || null,
        corte_id: null,
        tipo: 'visita',
        concepto: `Visita Socio: ${socio.nombre}`,
        monto: parseFloat(monto),
        metodo_pago: metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo',
      });

      return res.status(201).json({
        ok: true,
        mensaje: `Visita cobrada para ${socio.nombre}. Acceso permitido por hoy.`,
        data: {
          socio_nombre: socio.nombre,
          venta,
        },
      });
    } catch (error) {
      console.error('Error en cobrarVisitaSocio:', error);
      return res.status(500).json({ ok: false, error: 'Error al registrar visita de socio.' });
    }
  },

  /**
   * Cobro de pase por día a persona no registrada en el sistema.
   * POST /api/recepcion/visita-general
   */
  async cobrarVisitaGeneral(req, res) {
    try {
      const { nombre_cliente, monto, metodo_pago = 'efectivo' } = req.body;
      const gimnasioId = req.gimnasio_id;

      if (monto === undefined) {
        return res.status(400).json({ ok: false, error: 'Monto de la visita es obligatorio.' });
      }

      const concepto = nombre_cliente && nombre_cliente.trim() !== ''
        ? `Visita General: ${nombre_cliente.trim()}`
        : 'Pase de Visita General Diaria';

      const venta = await Venta.create({
        gimnasio_id: gimnasioId,
        socio_id: null,
        usuario_id: req.usuario_id || req.usuario?.id || null,
        corte_id: null,
        tipo: 'visita',
        concepto,
        monto: parseFloat(monto),
        metodo_pago: metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo',
      });

      return res.status(201).json({
        ok: true,
        mensaje: 'Visita general cobrada exitosamente.',
        data: venta,
      });
    } catch (error) {
      console.error('Error en cobrarVisitaGeneral:', error);
      return res.status(500).json({ ok: false, error: 'Error al registrar visita general.' });
    }
  },

  /**
   * Venta de producto con descuento atómico de inventario (Transacción).
   * POST /api/recepcion/vender-producto
   */
  async venderProducto(req, res) {
    const t = await sequelize.transaction();
    try {
      const { producto_id, cantidad = 1, metodo_pago = 'efectivo' } = req.body;
      const gimnasioId = req.gimnasio_id;

      if (!producto_id) {
        await t.rollback();
        return res.status(400).json({ ok: false, error: 'producto_id es obligatorio.' });
      }

      const cant = parseInt(cantidad, 10);
      if (isNaN(cant) || cant <= 0) {
        await t.rollback();
        return res.status(400).json({ ok: false, error: 'La cantidad debe ser mayor a 0.' });
      }

      const producto = await Producto.findOne({
        where: { id: producto_id, gimnasio_id: gimnasioId, activo: true },
        transaction: t,
        lock: true,
      });

      if (!producto) {
        await t.rollback();
        return res.status(404).json({ ok: false, error: 'Producto no encontrado o inactivo.' });
      }

      if (producto.stock < cant) {
        await t.rollback();
        return res.status(400).json({
          ok: false,
          error: `Stock insuficiente. Disponible: ${producto.stock}, Solicitado: ${cant}`,
        });
      }

      producto.stock -= cant;
      await producto.save({ transaction: t });

      const montoTotal = parseFloat(producto.precio) * cant;
      const venta = await Venta.create(
        {
          gimnasio_id: gimnasioId,
          socio_id: null,
          usuario_id: req.usuario_id || req.usuario?.id || null,
          corte_id: null,
          tipo: 'producto',
          concepto: `${cant}x ${producto.nombre}`,
          monto: montoTotal,
          metodo_pago: metodo_pago === 'transferencia' ? 'transferencia' : 'efectivo',
        },
        { transaction: t }
      );

      await t.commit();

      return res.status(201).json({
        ok: true,
        mensaje: `Venta realizada: ${cant}x ${producto.nombre} ($${montoTotal.toFixed(2)}).`,
        data: {
          venta,
          stock_restante: producto.stock,
        },
      });
    } catch (error) {
      await t.rollback();
      console.error('Error en venderProducto:', error);
      return res.status(500).json({ ok: false, error: 'Error al procesar la venta de producto.' });
    }
  },

  // ===========================================================================
  // 4. CORTE DE CAJA Y ARQUEO
  // ===========================================================================

  /**
   * Resumen del acumulado de ventas abiertas (turno actual en mostrador).
   * GET /api/recepcion/corte/resumen
   */
  async obtenerResumenCorte(req, res) {
    try {
      const gimnasioId = req.gimnasio_id;

      const ventasAbiertas = await Venta.findAll({
        where: {
          gimnasio_id: gimnasioId,
          corte_id: null,
        },
        order: [['creado_en', 'ASC']],
      });

      let totalEfectivo = 0;
      let totalTransferencia = 0;
      let totalGeneral = 0;

      ventasAbiertas.forEach((v) => {
        const monto = parseFloat(v.monto);
        totalGeneral += monto;
        if (v.metodo_pago === 'efectivo') {
          totalEfectivo += monto;
        } else if (v.metodo_pago === 'transferencia') {
          totalTransferencia += monto;
        }
      });

      return res.status(200).json({
        ok: true,
        data: {
          total_ventas: ventasAbiertas.length,
          total_efectivo: totalEfectivo,
          total_transferencia: totalTransferencia,
          total_general: totalGeneral,
          ventas: ventasAbiertas,
        },
      });
    } catch (error) {
      console.error('Error en obtenerResumenCorte:', error);
      return res.status(500).json({ ok: false, error: 'Error al consultar acumulado de caja.' });
    }
  },

  /**
   * Cierre de turno y congelación de corte de caja (Transacción atómica).
   * POST /api/recepcion/corte/cerrar
   */
  async cerrarCorteCaja(req, res) {
    const t = await sequelize.transaction();
    try {
      const { notas } = req.body;
      const gimnasioId = req.gimnasio_id;

      const ventasAbiertas = await Venta.findAll({
        where: {
          gimnasio_id: gimnasioId,
          corte_id: null,
        },
        transaction: t,
        lock: true,
      });

      let totalEfectivo = 0;
      let totalTransferencia = 0;
      let totalGeneral = 0;

      ventasAbiertas.forEach((v) => {
        const monto = parseFloat(v.monto);
        totalGeneral += monto;
        if (v.metodo_pago === 'efectivo') {
          totalEfectivo += monto;
        } else if (v.metodo_pago === 'transferencia') {
          totalTransferencia += monto;
        }
      });

      const corte = await CorteCaja.create(
        {
          gimnasio_id: gimnasioId,
          total_efectivo: totalEfectivo,
          total_transferencia: totalTransferencia,
          total_general: totalGeneral,
          notas: notas ? notas.trim() : null,
        },
        { transaction: t }
      );

      const ventasIds = ventasAbiertas.map((v) => v.id);
      if (ventasIds.length > 0) {
        await Venta.update(
          { corte_id: corte.id },
          {
            where: { id: ventasIds },
            transaction: t,
          }
        );
      }

      await t.commit();

      return res.status(201).json({
        ok: true,
        mensaje: `Corte de caja cerrado con éxito. Total: $${totalGeneral.toFixed(2)}. Mostrador reseteado a $0.00.`,
        data: {
          corte,
          ventas_congeladas: ventasIds.length,
        },
      });
    } catch (error) {
      await t.rollback();
      console.error('Error en cerrarCorteCaja:', error);
      return res.status(500).json({ ok: false, error: 'Error al cerrar corte de caja.' });
    }
  },
};

// Aliases para compatibilidad
RecepcionController.resumenCorteAbierto = RecepcionController.obtenerResumenCorte;
RecepcionController.cerrarCorte = RecepcionController.cerrarCorteCaja;

module.exports = RecepcionController;
