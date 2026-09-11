const jwt = require('jsonwebtoken');
const { Usuario, Gimnasio } = require('../models');

/**
 * Middleware para autenticar administradores mediante Token JWT Bearer.
 */
async function authAdmin(req, res, next) {
  try {
    const authHeader = req.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        ok: false,
        error: 'Acceso no autorizado: Token JWT no proporcionado en cabecera Authorization (Bearer <token>).',
      });
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET || 'super_secret_jwt_key_saas_gyms_2026';

    let decoded;
    try {
      decoded = jwt.verify(token, secret);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({
          ok: false,
          error: 'La sesión ha expirado. Inicie sesión nuevamente.',
        });
      }
      return res.status(401).json({
        ok: false,
        error: 'Token de autenticación inválido o alterado.',
      });
    }

    // Validar usuario en base de datos junto con su gimnasio
    const usuario = await Usuario.findByPk(decoded.id, {
      include: [{ model: Gimnasio, as: 'gimnasio' }],
    });

    if (!usuario) {
      return res.status(401).json({
        ok: false,
        error: 'El usuario asociado al token no existe.',
      });
    }

    if (!usuario.cuenta_activa) {
      return res.status(403).json({
        ok: false,
        error: 'Su cuenta no se encuentra activada o ha sido desactivada.',
      });
    }

    if (usuario.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        error: 'Permisos insuficientes: Requiere rol de Administrador del gimnasio.',
      });
    }

    // Defensa en profundidad: Validar estado activo del gimnasio para rol admin
    if (usuario.gimnasio_id) {
      const hoy = new Date().toISOString().split('T')[0];
      const gimnasio = usuario.gimnasio;

      if (!gimnasio || gimnasio.estado_saas !== 'activo' || (gimnasio.fecha_corte && gimnasio.fecha_corte < hoy)) {
        return res.status(403).json({
          ok: false,
          error: 'El servicio SaaS para este gimnasio se encuentra suspendido.',
          bloqueado_por_saas: true,
        });
      }
    }

    // Inyección de variables en el request para aislamiento multi-tenant
    req.usuario = usuario;
    req.usuario_id = usuario.id;
    req.gimnasio_id = usuario.gimnasio_id;
    req.admin = {
      id: usuario.id,
      gimnasio_id: usuario.gimnasio_id,
      nombre: usuario.nombre,
      email: usuario.email,
      rol: usuario.rol,
    };

    next();
  } catch (error) {
    console.error('Error en middleware authAdmin:', error);
    return res.status(500).json({
      ok: false,
      error: 'Error interno en la autenticación del administrador.',
    });
  }
}

module.exports = authAdmin;
