const express = require('express');
const router = express.Router();
const socioPublicoController = require('../controllers/socioPublicoController');

// Ruta pública (sin autenticación previa) para visualización de carnet digital
router.get('/socio/:token_qr', socioPublicoController.obtenerCarnetSocio);

module.exports = router;
