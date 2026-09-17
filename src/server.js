require('dotenv').config();
const app = require('./app');
const { sequelize } = require('./models');

const PORT = process.env.PORT || 3000;

/**
 * Función principal para arrancar el servidor e inicializar la base de datos con Sequelize.
 */
async function iniciarServidor() {
  // 0. Validar existencia y robustez de las claves secretas JWT
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
    console.error('❌ ERROR FATAL: La variable de entorno JWT_SECRET no está configurada o es insegura.');
    process.exit(1);
  }

  if (process.env.JWT_REFRESH_SECRET && process.env.JWT_REFRESH_SECRET.trim().length < 16) {
    console.warn('⚠️ ADVERTENCIA: JWT_REFRESH_SECRET configurado tiene menos de 16 caracteres.');
  }

  // 1. Abrir el puerto inmediatamente en 0.0.0.0 para que el escáner de Render detecte el servicio
  const servidor = app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor ejecutándose en el puerto ${PORT}`);
    console.log(`🌐 Ambiente: ${process.env.NODE_ENV || 'development'}`);
    console.log(`📡 URL base: http://localhost:${PORT}`);
  });

  // Manejo de apagado controlado (Graceful Shutdown)
  const detenerServidor = async () => {
    console.log('\n🛑 Cerrando servidor y conexiones de base de datos...');
    servidor.close(async () => {
      await sequelize.close();
      console.log('🔒 Conexión a la base de datos cerrada.');
      process.exit(0);
    });
  };

  process.on('SIGINT', detenerServidor);
  process.on('SIGTERM', detenerServidor);

  // 2. Conectar y sincronizar la base de datos sin retrasar el enlace del puerto de red
  try {
    console.log('🔄 Conectando con la base de datos PostgreSQL mediante Sequelize...');
    await sequelize.authenticate();
    console.log('✅ Conexión a PostgreSQL establecida con éxito.');

    // Sincronización automática de modelos definidos en src/models/
    console.log('📦 Sincronizando modelos con la base de datos...');
    await sequelize.sync();
    console.log('✅ Esquema y tablas sincronizados correctamente.');
  } catch (error) {
    console.error('❌ Error crítico al inicializar la base de datos:', error.message);
    if (error.original) {
      console.error('🔍 Detalle del error de base de datos:', error.original.message);
    }
    process.exit(1);
  }
}

iniciarServidor();