const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const authAdmin = require('../middlewares/authAdmin');
const verificarSaaS = require('../middlewares/verificarSaaS');

// Middleware global para todas las rutas de Administrador:
// Requiere autenticación JWT de Admin y suscripción SaaS activa
router.use(authAdmin, verificarSaaS);

// 1. Gestión de Planes
router.get('/planes', adminController.obtenerPlanes);
router.post('/planes', adminController.crearPlan);
router.put('/planes/:id', adminController.actualizarPlan);
router.delete('/planes/:id', adminController.eliminarPlan);
router.patch('/planes/:id/estado', adminController.cambiarEstadoPlan);

// 2. Gestión de Productos e Inventario
router.get('/productos', adminController.obtenerProductos);
router.post('/productos', adminController.crearProducto);
router.put('/productos/:id', adminController.actualizarProducto);
router.delete('/productos/:id', adminController.eliminarProducto);
router.patch('/productos/:id/estado', adminController.cambiarEstadoProducto);

// 3. Control y Baja de Socios
router.get('/socios', adminController.obtenerSocios);
router.patch('/socios/:id/baja', adminController.darDeBajaSocio);

// 4. CRUD Completo de Recepcionistas
router.get('/recepcionistas', adminController.listarRecepcionistas);
router.post('/recepcionistas', adminController.crearRecepcionista);
router.put('/recepcionistas/:id', adminController.actualizarRecepcionista);
router.delete('/recepcionistas/:id', adminController.eliminarRecepcionista);
router.patch('/recepcionistas/:id/estado', adminController.cambiarEstadoRecepcionista);

// 5. Caja e Historial de Cortes
router.get('/cortes', adminController.obtenerHistorialCortes);
router.get('/cortes/:id', adminController.obtenerDetalleCorte);
router.get('/dashboard', adminController.obtenerDashboard);

module.exports = router;
