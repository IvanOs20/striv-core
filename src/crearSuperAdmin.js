require('dotenv').config();
const bcrypt = require('bcryptjs');
const { sequelize, Usuario } = require('./models');

/**
 * Script de inicialización (seeder) para el usuario Super Administrador del SaaS.
 */
async function crearSuperAdmin() {
  console.log('===============================================================');
  console.log('🛡️  INICIALIZACIÓN DEL USUARIO SUPER ADMINISTRADOR (SAAS)');
  console.log('===============================================================\n');

  try {
    // 1. Conexión y autenticación a la base de datos
    await sequelize.authenticate();
    console.log('🔄 Conexión con PostgreSQL establecida.');

    // Sincronizar modelos para asegurar que las tablas existan
    await sequelize.sync({ alter: true });

    // 2. Definición de credenciales
    const email = (process.env.SUPERADMIN_EMAIL || 'superadmin@saas.com').toLowerCase().trim();
    const password = process.env.SUPERADMIN_PASSWORD || 'Admin12345*';
    const nombre = 'Super Administrador';

    // 3. Verificación de existencia previa
    const usuarioExistente = await Usuario.findOne({
      where: { email },
    });

    if (usuarioExistente) {
      console.log(`\nℹ️  [INFO] El Super Admin ya se encuentra registrado: ${email}`);
      console.log(`   ID: ${usuarioExistente.id}`);
      console.log(`   Rol: ${usuarioExistente.rol}`);
      console.log(`   Cuenta Activa: ${usuarioExistente.cuenta_activa}\n`);
      return;
    }

    // 4. Hasheo seguro de contraseña
    const passwordHash = await bcrypt.hash(password, 10);

    // 5. Creación del Super Administrador
    const nuevoSuperAdmin = await Usuario.create({
      nombre,
      email,
      password: passwordHash,
      rol: 'superadmin',
      cuenta_activa: true,
      gimnasio_id: null,
      token_activacion: null,
    });

    console.log('\n✅ Super Administrador creado exitosamente');
    console.log('---------------------------------------------------------------');
    console.log(`🆔 ID:          ${nuevoSuperAdmin.id}`);
    console.log(`👤 Nombre:      ${nuevoSuperAdmin.nombre}`);
    console.log(`📧 Email:       ${email}`);
    console.log(`🔑 Contraseña:  ${password}`);
    console.log(`👑 Rol:         ${nuevoSuperAdmin.rol}`);
    console.log(`🟢 Estado:      Activo (${nuevoSuperAdmin.cuenta_activa})`);
    console.log('---------------------------------------------------------------\n');
  } catch (error) {
    console.error('\n❌ Error al crear el Super Administrador:', error.message);
    if (error.original) {
      console.error('🔍 Detalle PostgreSQL:', error.original.message);
    }
    process.exitCode = 1;
  } finally {
    console.log('🔒 Cerrando conexión a la base de datos...');
    await sequelize.close();
    console.log('👋 Proceso finalizado.');
  }
}

crearSuperAdmin();
