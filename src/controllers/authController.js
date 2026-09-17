const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { Usuario, Gimnasio } = require('../models');
const { resend, enviarCorreoRecuperacion } = require('../config/mailer');

const isProd = process.env.NODE_ENV === 'production';

/**
 * Configuración estandarizada para cookie segura de Refresh Token
 */
const getCookieOptions = () => ({
  httpOnly: true,
  secure: isProd, // true en HTTPS/Producción (Render)
  sameSite: isProd ? 'lax' : 'lax',
  domain: isProd ? '.striv.site' : undefined, // Permite compartir cookie first-party con striv.site
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 días
  path: '/',
});

const AuthController = {
  /**
   * Activación de cuenta mediante enlace con token criptográfico seguro.
   * POST /api/auth/activar-cuenta
   */
  async activarCuenta(req, res) {
    try {
      const { token, password } = req.body;

      if (!token || !password) {
        return res.status(400).json({
          ok: false,
          error: 'Debe proporcionar el token de activación y su nueva contraseña.',
        });
      }

      if (password.length < 6) {
        return res.status(400).json({
          ok: false,
          error: 'La contraseña debe tener al menos 6 caracteres.',
        });
      }

      // 1. Buscar usuario por token de activación
      const usuario = await Usuario.findOne({
        where: {
          token_activacion: token.trim(),
        },
      });

      if (!usuario) {
        return res.status(400).json({
          ok: false,
          error: 'El enlace de activación es inválido o ya fue utilizado.',
        });
      }

      // 2. Hashear la contraseña definitiva
      const passwordHash = await bcrypt.hash(password, 10);

      // 3. Activar cuenta y quemar el token de activación
      usuario.password = passwordHash;
      usuario.cuenta_activa = true;
      usuario.token_activacion = null;
      await usuario.save();

      return res.status(200).json({
        ok: true,
        mensaje: 'Cuenta activada exitosamente. Ya puedes iniciar sesión.',
      });
    } catch (error) {
      console.error('Error en AuthController.activarCuenta:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al procesar la activación de la cuenta.',
      });
    }
  },

  /**
   * Inicio de sesión centralizado con Arquitectura de Token Dividido:
   * - Access Token en payload JSON (15 minutos)
   * - Refresh Token en cookie HttpOnly (7 días)
   * POST /api/auth/login
   */
  async login(req, res) {
    try {
      const inputEmail = req.body.email || req.body.correo;
      const { password } = req.body;

      if (!inputEmail || !password) {
        return res.status(400).json({
          ok: false,
          error: 'Por favor proporcione correo electrónico y contraseña.',
        });
      }

      // 1. Buscar usuario por email incluyendo datos del gimnasio si aplica
      const usuario = await Usuario.findOne({
        where: {
          email: inputEmail.toLowerCase().trim(),
        },
        include: [{ model: Gimnasio, as: 'gimnasio' }],
      });

      if (!usuario) {
        return res.status(401).json({
          ok: false,
          error: 'Credenciales inválidas (correo o contraseña incorrectos).',
        });
      }

      // 2. Validar que la cuenta esté activada
      if (!usuario.cuenta_activa) {
        return res.status(403).json({
          ok: false,
          error: 'Tu cuenta aún no está activada. Revisa tu correo institucional o de bienvenida.',
        });
      }

      // 3. Comparar contraseñas con bcrypt
      const passwordValida = await bcrypt.compare(password, usuario.password);
      if (!passwordValida) {
        return res.status(401).json({
          ok: false,
          error: 'Credenciales inválidas (correo o contraseña incorrectos).',
        });
      }

      // 4. Validación SaaS para usuarios asociados a un gimnasio (admin y recepcion)
      if (usuario.rol !== 'superadmin') {
        const gimnasio = usuario.gimnasio;
        if (!gimnasio || gimnasio.estado_saas !== 'activo') {
          return res.status(403).json({
            ok: false,
            error: 'El servicio SaaS del gimnasio se encuentra suspendido. Contacte a administración.',
          });
        }

        if (gimnasio.fecha_corte) {
          const hoy = new Date().toISOString().split('T')[0];
          if (gimnasio.fecha_corte < hoy) {
            return res.status(403).json({
              ok: false,
              error: `La suscripción del gimnasio venció el ${gimnasio.fecha_corte}. Contacte a administración para renovar.`,
              fecha_corte: gimnasio.fecha_corte,
            });
          }
        }
      }

      // 5. Generar Access Token (15 minutos) y Refresh Token (7 días)
      const secret = process.env.JWT_SECRET;
      const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;

      const accessTokenExpiresIn = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
      const refreshTokenExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

      const payload = {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        gimnasio_id: usuario.gimnasio_id,
      };

      const accessToken = jwt.sign(payload, secret, { expiresIn: accessTokenExpiresIn });

      const refreshPayload = {
        id: usuario.id,
        rol: usuario.rol,
      };

      const refreshToken = jwt.sign(refreshPayload, refreshSecret, { expiresIn: refreshTokenExpiresIn });

      // Inyectar Refresh Token en Cookie HttpOnly
      res.cookie('refreshToken', refreshToken, getCookieOptions());

      return res.status(200).json({
        ok: true,
        mensaje: 'Inicio de sesión exitoso.',
        accessToken,
        token: accessToken, // Alias retrocompatible para frontend existente
        usuario: {
          id: usuario.id,
          nombre: usuario.nombre,
          email: usuario.email,
          rol: usuario.rol,
          gimnasio_id: usuario.gimnasio_id,
          gimnasio_nombre: usuario.gimnasio ? usuario.gimnasio.nombre : null,
        },
      });
    } catch (error) {
      console.error('Error en AuthController.login:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno en el proceso de autenticación.',
      });
    }
  },

  /**
   * Solicita el restablecimiento de contraseña enviando un correo vía Resend.
   * POST /api/auth/olvido-password
   */
  async solicitarRecuperacion(req, res) {
    try {
      const inputEmail = req.body.email || req.body.correo;

      if (!inputEmail) {
        return res.status(400).json({
          ok: false,
          error: 'Debe ingresar un correo electrónico.',
        });
      }

      const usuario = await Usuario.findOne({
        where: {
          email: inputEmail.toLowerCase().trim(),
        },
      });

      // Por seguridad y prevención de ataques de enumeración, responde siempre con mensaje positivo
      if (!usuario) {
        return res.status(200).json({
          ok: true,
          mensaje: 'Si el correo existe en nuestra plataforma, se ha enviado un enlace para restablecer la contraseña.',
        });
      }

      // 1. Generar token seguro y fecha de expiración (24 horas)
      const token = crypto.randomBytes(32).toString('hex');
      const expiracion = new Date(Date.now() + 24 * 60 * 60 * 1000);

      usuario.reset_password_token = token;
      usuario.reset_password_expires = expiracion;
      await usuario.save();

      // 2. Enviar correo transaccional de recuperación
      try {
        await enviarCorreoRecuperacion({
          to: usuario.email,
          nombre: usuario.nombre,
          token,
        });
      } catch (mailError) {
        console.error('Error al enviar correo con Resend:', mailError);
      }

      return res.status(200).json({
        ok: true,
        mensaje: 'Si el correo existe en nuestra plataforma, se ha enviado un enlace para restablecer la contraseña.',
      });
    } catch (error) {
      console.error('Error en AuthController.solicitarRecuperacion:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al procesar la solicitud de recuperación.',
      });
    }
  },

  /**
   * Restablece la contraseña utilizando el token temporal recibido por correo.
   * POST /api/auth/cambiar-password
   */
  async restablecerPassword(req, res) {
    try {
      const { token, nuevo_password, password } = req.body;
      const passToSet = nuevo_password || password;

      if (!token || !passToSet) {
        return res.status(400).json({
          ok: false,
          error: 'Debe proporcionar el token de recuperación y la nueva contraseña.',
        });
      }

      if (passToSet.length < 6) {
        return res.status(400).json({
          ok: false,
          error: 'La nueva contraseña debe tener al menos 6 caracteres.',
        });
      }

      // 1. Buscar usuario con token válido y fecha de expiración vigente
      const usuario = await Usuario.findOne({
        where: {
          reset_password_token: token.trim(),
          reset_password_expires: {
            [Op.gt]: new Date(),
          },
        },
      });

      if (!usuario) {
        return res.status(400).json({
          ok: false,
          error: 'El enlace de recuperación es inválido o ha expirado.',
        });
      }

      // 2. Hashear nueva contraseña
      const passwordHash = await bcrypt.hash(passToSet, 10);

      // 3. Actualizar contraseña, activar cuenta si estaba inactiva y quemar el token
      usuario.password = passwordHash;
      usuario.cuenta_activa = true;
      usuario.reset_password_token = null;
      usuario.reset_password_expires = null;
      await usuario.save();

      return res.status(200).json({
        ok: true,
        mensaje: 'Contraseña actualizada correctamente. Ya puede iniciar sesión.',
      });
    } catch (error) {
      console.error('Error en AuthController.restablecerPassword:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al restablecer la contraseña.',
      });
    }
  },

  /**
   * Obtiene los datos del usuario en sesión.
   * GET /api/auth/perfil
   */
  async perfil(req, res) {
    try {
      const usuarioId = req.usuario?.id || req.admin?.id || req.superAdmin?.id;
      const usuario = await Usuario.findByPk(usuarioId, {
        attributes: ['id', 'gimnasio_id', 'nombre', 'email', 'rol', 'cuenta_activa', 'creado_en'],
        include: [{ model: Gimnasio, as: 'gimnasio' }],
      });

      if (!usuario) {
        return res.status(404).json({
          ok: false,
          error: 'Usuario no encontrado.',
        });
      }

      // Validación SaaS para usuarios asociados a un gimnasio (admin y recepcion)
      if (usuario.rol !== 'superadmin') {
        const hoy = new Date().toISOString().split('T')[0];
        const gimnasio = usuario.gimnasio;

        if (!gimnasio || gimnasio.estado_saas !== 'activo' || (gimnasio.fecha_corte && gimnasio.fecha_corte < hoy)) {
          return res.status(403).json({
            ok: false,
            error: 'El acceso a este gimnasio se encuentra suspendido.',
            bloqueado_por_saas: true,
          });
        }
      }

      return res.status(200).json({
        ok: true,
        data: usuario,
      });
    } catch (error) {
      console.error('Error en AuthController.perfil:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error al obtener datos del perfil.',
      });
    }
  },

  /**
   * Refresco silencioso de sesión mediante cookie HttpOnly.
   * POST /api/auth/refresh
   */
  async refreshToken(req, res) {
    try {
      const tokenCookie = req.cookies?.refreshToken;

      if (!tokenCookie) {
        return res.status(401).json({
          ok: false,
          error: 'Token de refresco ausente',
        });
      }

      const refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;

      let decoded;
      try {
        decoded = jwt.verify(tokenCookie, refreshSecret);
      } catch (err) {
        res.clearCookie('refreshToken', getCookieOptions());
        return res.status(403).json({
          ok: false,
          error: 'Token de refresco inválido o expirado',
        });
      }

      // Validar usuario en base de datos junto con su gimnasio
      const usuario = await Usuario.findByPk(decoded.id, {
        include: [{ model: Gimnasio, as: 'gimnasio' }],
      });

      if (!usuario || !usuario.cuenta_activa) {
        res.clearCookie('refreshToken', getCookieOptions());
        return res.status(403).json({
          ok: false,
          error: 'Usuario inactivo o no encontrado.',
        });
      }

      // Validación SaaS para usuarios asociados a un gimnasio (admin y recepcion)
      if (usuario.rol !== 'superadmin') {
        const gimnasio = usuario.gimnasio;
        if (!gimnasio || gimnasio.estado_saas !== 'activo') {
          res.clearCookie('refreshToken', getCookieOptions());
          return res.status(403).json({
            ok: false,
            error: 'El servicio SaaS del gimnasio se encuentra suspendido.',
            bloqueado_por_saas: true,
          });
        }

        if (gimnasio.fecha_corte) {
          const hoy = new Date().toISOString().split('T')[0];
          if (gimnasio.fecha_corte < hoy) {
            res.clearCookie('refreshToken', getCookieOptions());
            return res.status(403).json({
              ok: false,
              error: `La suscripción del gimnasio venció el ${gimnasio.fecha_corte}.`,
              bloqueado_por_saas: true,
              fecha_corte: gimnasio.fecha_corte,
            });
          }
        }
      }

      // Generar nuevo Access Token de 15 minutos
      const secret = process.env.JWT_SECRET;
      const expiresIn = process.env.JWT_ACCESS_EXPIRES_IN || '15m';

      const payload = {
        id: usuario.id,
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
        gimnasio_id: usuario.gimnasio_id,
      };

      const nuevoAccessToken = jwt.sign(payload, secret, { expiresIn });

      return res.status(200).json({
        ok: true,
        accessToken: nuevoAccessToken,
        token: nuevoAccessToken, // Alias retrocompatible
        usuario: {
          id: usuario.id,
          nombre: usuario.nombre,
          email: usuario.email,
          rol: usuario.rol,
          gimnasio_id: usuario.gimnasio_id,
          gimnasio_nombre: usuario.gimnasio ? usuario.gimnasio.nombre : null,
        },
      });
    } catch (error) {
      console.error('Error en AuthController.refreshToken:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al procesar el refresco de sesión.',
      });
    }
  },

  /**
   * Cierre de sesión y destrucción de cookie HttpOnly.
   * POST /api/auth/logout
   */
  async logout(req, res) {
    try {
      res.clearCookie('refreshToken', getCookieOptions());
      return res.status(200).json({
        ok: true,
        mensaje: 'Sesión cerrada exitosamente',
      });
    } catch (error) {
      console.error('Error en AuthController.logout:', error);
      return res.status(500).json({
        ok: false,
        error: 'Error interno al cerrar sesión.',
      });
    }
  },
};

// Aliases para compatibilidad
AuthController.refresh = AuthController.refreshToken;

module.exports = AuthController;
