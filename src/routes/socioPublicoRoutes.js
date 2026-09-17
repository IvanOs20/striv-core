const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const socioPublicoController = require('../controllers/socioPublicoController');

/**
 * Limitador dedicado para la consulta pública de carnet digital.
 * 60 peticiones por ventana de 5 minutos por IP.
 */
const carnetLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 minutos
  limit: 60, // Límite de 60 consultas por IP
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: true },
  message: {
    ok: false,
    error: 'Límite de consultas excedido. Por favor, intenta de nuevo en unos minutos.',
  },
});

// Ruta pública (sin autenticación previa) para visualización de carnet digital
router.get('/socio/:token_qr', carnetLimiter, socioPublicoController.obtenerCarnetSocio);

module.exports = router;
