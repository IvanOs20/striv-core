const jwt = require('jsonwebtoken');
const { Usuario } = require('../models');

/**
 * Middleware para autenticar usuarios con rol Super Administrador (Propietario del SaaS).
 */
async function authSuperAdmin(req, res, next) {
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
          error: 'La sesión de Super Administrador ha expirado. Inicie sesión nuevamente.',
        });
      }
      return res.status(401).json({
        ok: false,
        error: 'Token de autenticación inválido o alterado.',
      });
    }

    // Validar usuario en base de datos
    const usuario = await Usuario.findByPk(decoded.id);

    if (!usuario) {
      return res.status(401).json({
        ok: false,
        error: 'El usuario asociado al token no existe.',
      });
    }

    if (!usuario.cuenta_activa) {
      return res.status(403).json({
        ok: false,
        error: 'La cuenta de Super Administrador no está activada o se encuentra desactivada.',
      });
    }

    if (usuario.rol !== 'superadmin') {
      return res.status(403).json({
        ok: false,
        error: 'Acceso restringido: Se requieren privilegios de Super Administrador de la plataforma.',
      });
    }

    // Inyectar usuario en request
    req.usuario = usuario;
    req.usuario_id = usuario.id;
    req.superAdmin = usuario;

    next();
  } catch (error) {
    console.error('Error en middleware authSuperAdmin:', error);
    return res.status(500).json({
      ok: false,
      error: 'Error interno en la autenticación del Super Administrador.',
    });
  }
}

module.exports = authSuperAdmin;
