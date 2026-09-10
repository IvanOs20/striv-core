const express = require('express');
const router = express.Router();
const recepcionController = require('../controllers/recepcionController');
const authRecepcion = require('../middlewares/authRecepcion');
const verificarSaaS = require('../middlewares/verificarSaaS');

// Middleware global para todas las rutas de Recepción:
// Requiere autenticación de terminal persistente y suscripción SaaS activa
router.use(authRecepcion, verificarSaaS);

// 1. Catálogos y Búsqueda
router.get('/catalogos', recepcionController.obtenerCatalogos);
router.get('/socios/buscar', recepcionController.buscarSocio);

// 2. Operaciones de Mostrador
router.post('/socios/nuevo', recepcionController.registrarNuevoSocio);
router.post('/socios/:id/renovar', recepcionController.renovarMembresia);
router.post('/socios/:id/visita', recepcionController.cobrarVisitaSocio);
router.post('/visita-general', recepcionController.cobrarVisitaGeneral);
router.post('/vender-producto', recepcionController.venderProducto);

// 3. Corte Diario
router.get('/corte/resumen', recepcionController.obtenerResumenCorte);
router.post('/corte/cerrar', recepcionController.cerrarCorteCaja);

module.exports = router;
