const { Gimnasio } = require('../models');

/**
 * Middleware para validar el estado de suscripción SaaS del gimnasio.
 * Intercepta `req.gimnasio_id` inyectado por los middlewares de autenticación.
 */
async function verificarSaaS(req, res, next) {
  try {
    const gimnasioId = req.gimnasio_id;

    if (!gimnasioId) {
      return res.status(400).json({
        ok: false,
        error: 'Identificador de gimnasio no encontrado en la solicitud.',
      });
    }

    const gimnasio = await Gimnasio.findByPk(gimnasioId);

    if (!gimnasio) {
      return res.status(404).json({
        ok: false,
        error: 'El gimnasio asociado no existe en la plataforma SaaS.',
      });
    }

    // 1. Validar estado general del tenant
    if (gimnasio.estado_saas !== 'activo') {
      return res.status(403).json({
        ok: false,
        error: 'El servicio SaaS para este gimnasio se encuentra suspendido. Contacte a soporte.',
      });
    }

    // 2. Validar fecha de corte de la suscripción
    if (gimnasio.fecha_corte) {
      const hoy = new Date().toISOString().split('T')[0];
      if (gimnasio.fecha_corte < hoy) {
        return res.status(403).json({
          ok: false,
          error: `La suscripción SaaS venció el ${gimnasio.fecha_corte}. Regularice su pago para continuar operando.`,
          fecha_corte: gimnasio.fecha_corte,
        });
      }
    }

    // Guardar referencia del gimnasio en req para uso en controladores
    req.gimnasio = gimnasio;
    next();
  } catch (error) {
    console.error('Error en middleware verificarSaaS:', error);
    return res.status(500).json({
      ok: false,
      error: 'Error interno al verificar el estado de la suscripción SaaS.',
    });
  }
}

module.exports = verificarSaaS;
