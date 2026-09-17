const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authAdmin = require('../middlewares/authAdmin');

// 1. Activación de Cuenta (Onboarding por enlace)
router.post('/activar-cuenta', authController.activarCuenta);

// 2. Inicio de sesión centralizado, refresco de token y cierre de sesión
router.post('/login', authController.login);
router.post('/refresh', authController.refreshToken);
router.post('/logout', authController.logout);

// 3. Perfil de usuario en sesión
router.get('/perfil', authAdmin, authController.perfil);

// 4. Recuperación de Contraseña
router.post('/olvido-password', authController.solicitarRecuperacion);
router.post('/cambiar-password', authController.restablecerPassword);

module.exports = router;
