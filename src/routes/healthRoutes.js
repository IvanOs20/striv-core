const express = require('express');
const router = express.Router();
const { sequelize } = require('../models');

/**
 * Endpoint de comprobación de salud del servicio y de la base de datos PostgreSQL.
 * GET /api/health
 */
router.get('/', async (req, res) => {
  try {
    await sequelize.authenticate();

    return res.status(200).json({
      ok: true,
      status: 'healthy',
      service: 'Gym SaaS Backend API',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  } catch (error) {
    console.error('❌ Fallo en comprobación de salud de base de datos:', error.message);
    return res.status(503).json({
      ok: false,
      status: 'unhealthy',
      service: 'Gym SaaS Backend API',
      error: 'Base de datos no disponible.',
    });
  }
});

module.exports = router;
