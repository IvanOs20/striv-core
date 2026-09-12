const { Sequelize, DataTypes } = require('sequelize');
const bcrypt = require('bcryptjs');

// Conexión directa a PostgreSQL en Render con SSL obligatorio
const DATABASE_URL = process.env.DATABASE_URL || "postgresql://striv_db_user:CGayxBJYyBqCoYkmTk21k7gtAxsdzuO0@dpg-dahkc7142hec7398fhhg-a.oregon-postgres.render.com/striv_db";

const sequelize = new Sequelize(DATABASE_URL, {
  dialect: 'postgres',
  dialectOptions: {
    ssl: {
      require: true,
      rejectUnauthorized: false,
    },
  },
  logging: false,
});

// Modelo Usuario adaptado a los campos del sistema STRYV
const Usuario = sequelize.define('Usuario', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  gimnasio_id: {
    type: DataTypes.UUID,
    allowNull: true,
  },
  nombre: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  rol: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'superadmin',
  },
  cuenta_activa: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  token_activacion: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  reset_password_token: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  reset_password_expires: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'usuarios',
  timestamps: true,
  createdAt: 'creado_en',
  updatedAt: 'actualizado_en',
  underscored: true,
});

async function main() {
  try {
    await sequelize.authenticate();
    console.log('✅ Conectado exitosamente a PostgreSQL en Render.');

    // Crea la tabla 'usuarios' si la base de datos está vacía
    await Usuario.sync();
    console.log('✅ Tabla "usuarios" lista y verificada en Render.');

    const email = (process.env.SUPERADMIN_EMAIL || 'superadmin@saas.com').toLowerCase().trim();
    const passwordPlana = process.env.SUPERADMIN_PASSWORD || 'Admin12345';
    const hashedPassword = await bcrypt.hash(passwordPlana, 10);

    const [usuario, creado] = await Usuario.findOrCreate({
      where: { email },
      defaults: {
        nombre: 'Super Administrador',
        email,
        password: hashedPassword,
        rol: 'superadmin',
        cuenta_activa: true,
        gimnasio_id: null,
        token_activacion: null,
      },
    });

    if (!creado) {
      await usuario.update({
        nombre: 'Super Administrador',
        password: hashedPassword,
        rol: 'superadmin',
        cuenta_activa: true,
        gimnasio_id: null,
        token_activacion: null,
      });
      console.log('🔄 Usuario Super Admin existente actualizado y activado.');
    } else {
      console.log('🎉 Super Administrador creado exitosamente en la base de datos de Render.');
    }

    console.log('==================================================');
    console.log(`📧 Email: ${email}`);
    console.log(`🔑 Contraseña: ${passwordPlana}`);
    console.log('==================================================');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error al conectar o insertar:', error);
    process.exit(1);
  }
}

main();