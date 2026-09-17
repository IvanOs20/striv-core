const rateLimit = require('express-rate-limit');

/**
 * Limitador general de tráfico para la API.
 * 300 peticiones por ventana de 15 minutos por IP.
 */
const limiterGeneral = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  limit: 300, // Máximo de peticiones por IP
  standardHeaders: true, // Devuelve información de rate limit en cabeceras `RateLimit-*`
  legacyHeaders: false, // Deshabilita cabeceras `X-RateLimit-*`
  validate: { trustProxy: true },
  handler: (req, res) => {
    return res.status(429).json({
      ok: false,
      error: 'Demasiadas solicitudes desde esta IP. Intenta nuevamente en 15 minutos.',
    });
  },
});

/**
 * Limitador estricto para endpoints sensibles de autenticación y onboarding.
 * 10 intentos por ventana de 15 minutos por IP (mitiga ataques de fuerza bruta y protege cuotas de Resend).
 */
const limiterAuth = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  limit: 10, // Máximo de 10 intentos
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: true },
  handler: (req, res) => {
    return res.status(429).json({
      ok: false,
      error: 'Límite de intentos de autenticación excedido. Por favor, espera 15 minutos.',
    });
  },
});

module.exports = {
  limiterGeneral,
  limiterAuth,
};
