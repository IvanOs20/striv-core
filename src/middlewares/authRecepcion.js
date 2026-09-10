const jwt = require('jsonwebtoken');
const { Usuario } = require('../models');

/**
 * Middleware para autenticar al personal de recepción mediante Token JWT Bearer.
 * Permite acceso a usuarios autenticados con rol 'recepcion' o 'admin' cuya cuenta esté activa.
 */
async function authRecepcion(req, res, next) {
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

    const usuario = await Usuario.findByPk(decoded.id);

    if (!usuario) {
      return res.status(401).json({
        ok: false,
        error: 'El usuario operativo asociado al token no existe.',
      });
    }

    if (!usuario.cuenta_activa) {
      return res.status(403).json({
        ok: false,
        error: 'Su cuenta no se encuentra activa para operar en recepción.',
      });
    }

    // Validar que el rol sea 'recepcion' o 'admin'
    if (usuario.rol !== 'recepcion' && usuario.rol !== 'admin') {
      return res.status(403).json({
        ok: false,
        error: 'Acceso denegado: Se requiere rol de Recepción o Administrador.',
      });
    }

    req.usuario = usuario;
    req.usuario_id = usuario.id;
    req.gimnasio_id = usuario.gimnasio_id;

    next();
  } catch (error) {
    console.error('Error en middleware authRecepcion:', error);
    return res.status(500).json({
      ok: false,
      error: 'Error interno en la autenticación de recepción.',
    });
  }
}

module.exports = authRecepcion;
