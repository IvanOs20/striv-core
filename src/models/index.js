const sequelize = require('../config/database');

const Gimnasio = require('./gimnasioModel');
const Usuario = require('./usuarioModel');
const Plan = require('./planModel');
const Producto = require('./productoModel');
const Socio = require('./socioModel');
const CorteCaja = require('./corteModel');
const Venta = require('./ventaModel');

// =============================================================================
// DEFINICIÓN DE RELACIONES Y ASOCIACIONES (Arquitectura Multi-Tenant)
// =============================================================================

// 1. Relaciones 1:N de Gimnasio (Tenant) con sus entidades dependientes
Gimnasio.hasMany(Usuario, {
  foreignKey: 'gimnasio_id',
  as: 'usuarios',
  onDelete: 'CASCADE',
});
Usuario.belongsTo(Gimnasio, {
  foreignKey: 'gimnasio_id',
  as: 'gimnasio',
});

Gimnasio.hasMany(Plan, {
  foreignKey: 'gimnasio_id',
  as: 'planes',
  onDelete: 'CASCADE',
});
Plan.belongsTo(Gimnasio, {
  foreignKey: 'gimnasio_id',
  as: 'gimnasio',
});

Gimnasio.hasMany(Producto, {
  foreignKey: 'gimnasio_id',
  as: 'productos',
  onDelete: 'CASCADE',
});
Producto.belongsTo(Gimnasio, {
  foreignKey: 'gimnasio_id',
  as: 'gimnasio',
});

Gimnasio.hasMany(Socio, {
  foreignKey: 'gimnasio_id',
  as: 'socios',
  onDelete: 'CASCADE',
});
Socio.belongsTo(Gimnasio, {
  foreignKey: 'gimnasio_id',
  as: 'gimnasio',
});

Gimnasio.hasMany(CorteCaja, {
  foreignKey: 'gimnasio_id',
  as: 'cortes',
  onDelete: 'CASCADE',
});
CorteCaja.belongsTo(Gimnasio, {
  foreignKey: 'gimnasio_id',
  as: 'gimnasio',
});

Gimnasio.hasMany(Venta, {
  foreignKey: 'gimnasio_id',
  as: 'ventas',
  onDelete: 'CASCADE',
});
Venta.belongsTo(Gimnasio, {
  foreignKey: 'gimnasio_id',
  as: 'gimnasio',
});

// 2. Relaciones 1:N entre CorteCaja y Venta
CorteCaja.hasMany(Venta, {
  foreignKey: 'corte_id',
  as: 'ventas',
  onDelete: 'SET NULL',
});
Venta.belongsTo(CorteCaja, {
  foreignKey: 'corte_id',
  as: 'corte',
});

// 3. Relaciones 1:N entre Socio y Venta (Trazabilidad financiera del socio)
Socio.hasMany(Venta, {
  foreignKey: 'socio_id',
  as: 'ventas',
  onDelete: 'SET NULL',
});
Venta.belongsTo(Socio, {
  foreignKey: 'socio_id',
  as: 'socio',
});

// 4. Relaciones 1:N entre Usuario (Operador/Recepcionista) y Venta
Usuario.hasMany(Venta, {
  foreignKey: 'usuario_id',
  as: 'ventas_procesadas',
  onDelete: 'SET NULL',
});
Venta.belongsTo(Usuario, {
  foreignKey: 'usuario_id',
  as: 'usuario',
});

// =============================================================================
// EXPORTACIÓN DE SEQUELIZE Y MODELOS
// =============================================================================
module.exports = {
  sequelize,
  Gimnasio,
  Usuario,
  Plan,
  Producto,
  Socio,
  CorteCaja,
  Venta,
};
