require('dotenv').config();
const app = require('./app');
const { sequelize } = require('./models');

const PORT = process.env.PORT || 3000;

/**
 * Función principal para arrancar el servidor e inicializar la base de datos con Sequelize.
 */
async function iniciarServidor() {
  try {
    console.log('🔄 Conectando con la base de datos PostgreSQL mediante Sequelize...');
    await sequelize.authenticate();
    console.log('✅ Conexión a PostgreSQL establecida con éxito.');

    // Sincronización controlada: solo en desarrollo
    if (process.env.NODE_ENV !== 'production') {
      console.log('🔄 Sincronizando modelos con la base de datos (Entorno de Desarrollo)...');
      await sequelize.sync({ alter: true });
      console.log('✅ Tablas sincronizadas correctamente.');
    } else {
      console.log('🚀 Modo Producción activo: Omisión de sincronización automática de esquema DDL.');
    }

    const servidor = app.listen(PORT, () => {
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
  } catch (error) {
    console.error('❌ Error crítico al inicializar el servidor o la base de datos:', error.message);
    if (error.original) {
      console.error('🔍 Detalle del error de base de datos:', error.original.message);
    }
    process.exit(1);
  }
}

iniciarServidor();
