const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Gimnasio = sequelize.define(
  'Gimnasio',
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    nombre: {
      type: DataTypes.STRING(150),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    telefono: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    estado_saas: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'activo',
      validate: {
        isIn: [['activo', 'suspendido']],
      },
    },
    fecha_corte: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
  },
  {
    tableName: 'gimnasios',
  }
);

module.exports = Gimnasio;
