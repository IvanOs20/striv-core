const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const CorteCaja = sequelize.define(
  'CorteCaja',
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
    total_efectivo: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
      allowNull: false,
    },
    total_transferencia: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
      allowNull: false,
    },
    total_general: {
      type: DataTypes.DECIMAL(10, 2),
      defaultValue: 0.0,
      allowNull: false,
    },
    notas: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  },
  {
    tableName: 'cortes_caja',
  }
);

module.exports = CorteCaja;
