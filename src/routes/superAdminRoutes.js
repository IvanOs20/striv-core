const express = require('express');
const router = express.Router();
const superAdminController = require('../controllers/superAdminController');
const authSuperAdmin = require('../middlewares/authSuperAdmin');

// Todas las rutas de Super Admin requieren autenticación con rol 'superadmin'
router.use(authSuperAdmin);

// 1. Dashboard y supervisión de alertas de vencimiento
router.get('/dashboard', superAdminController.obtenerDashboard);

// 2. Gestión global de Gimnasios (Tenants)
router.get('/gimnasios', superAdminController.listarGimnasios);
router.get('/gimnasios/:id', superAdminController.obtenerDetalleGimnasio);
router.post('/gimnasios', superAdminController.crearGimnasio);
router.put('/gimnasios/:id', superAdminController.actualizarGimnasio);
router.patch('/gimnasios/:id/estado', superAdminController.cambiarEstadoGimnasio);
router.post('/gimnasios/:id/renovar', superAdminController.renovarSuscripcionGimnasio);

module.exports = router;
