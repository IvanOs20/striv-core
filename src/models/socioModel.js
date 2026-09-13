const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Socio = sequelize.define(
  'Socio',
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    gimnasio_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'gimnasios',
        key: 'id',
      },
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
    token_qr: {
      type: DataTypes.STRING(64),
      allowNull: false,
      unique: true,
    },
    fecha_vencimiento: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    estado: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'activo',
      validate: {
        isIn: [['activo', 'baja']],
      },
    },
  },
  {
    tableName: 'socios',
    indexes: [
      {
        unique: true,
        fields: ['gimnasio_id', 'telefono'],
        name: 'unique_socio_gym_telefono',
      },
    ],
  }
);

module.exports = Socio;
