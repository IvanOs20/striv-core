const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Plan = sequelize.define(
  'Plan',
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
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    dias_duracion: {
      type: DataTypes.INTEGER,
      allowNull: false,
      validate: {
        min: 1,
      },
    },
    precio: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: {
        min: 0,
      },
    },
    activo: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false,
    },
  },
  {
    tableName: 'planes',
  }
);

module.exports = Plan;
