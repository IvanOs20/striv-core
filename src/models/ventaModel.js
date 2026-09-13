const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Venta = sequelize.define(
  'Venta',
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
    socio_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'socios',
        key: 'id',
      },
    },
    usuario_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'usuarios',
        key: 'id',
      },
    },
    corte_id: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'cortes_caja',
        key: 'id',
      },
    },
    tipo: {
      type: DataTypes.STRING(20),
      allowNull: false,
      validate: {
        isIn: [['membresia', 'visita', 'producto']],
      },
    },
    concepto: {
      type: DataTypes.STRING(200),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    monto: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      validate: {
        min: 0,
      },
    },
    metodo_pago: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'efectivo',
      validate: {
        isIn: [['efectivo', 'transferencia']],
      },
    },
  },
  {
    tableName: 'ventas',
  }
);

module.exports = Venta;
