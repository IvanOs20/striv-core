require('dotenv').config();
const {
  sequelize,
  Gimnasio,
  Usuario,
  Plan,
  Producto,
  Socio,
  CorteCaja,
  Venta,
} = require('../src/models');

/**
 * Script de prueba integral para validar los modelos Sequelize y sus asociaciones en PostgreSQL.
 */
async function ejecutarPruebaModelos() {
  console.log('===============================================================');
  console.log('🧪 INICIANDO PRUEBAS DE MODELOS Y ASOCIACIONES (SEQUELIZE)');
  console.log('===============================================================\n');

  const timestamp = Date.now();

  try {
    // -------------------------------------------------------------------------
    // 1. CONEXIÓN Y SINCRONIZACIÓN
    // -------------------------------------------------------------------------
    console.log('1️⃣  Verificando conexión con PostgreSQL...');
    await sequelize.authenticate();
    console.log('   [OK] Conexión autenticada exitosamente.');

    console.log('\n2️⃣  Sincronizando esquema de base de datos...');
    await sequelize.sync({ alter: true });
    console.log('   [OK] Tablas y relaciones sincronizadas.');

    // -------------------------------------------------------------------------
    // 2. INSERCIÓN DE ENTIDADES DE PRUEBA
    // -------------------------------------------------------------------------
    console.log('\n3️⃣  Insertando datos de prueba...');

    // a) Gimnasio (Tenant)
    const gimnasio = await Gimnasio.create({
      nombre: `Gimnasio Sparta Test ${timestamp}`,
      telefono: '555-1234567',
      estado_saas: 'activo',
      fecha_corte: '2026-12-31',
    });
    console.log(`   [OK] Gimnasio creado: ID ${gimnasio.id} - ${gimnasio.nombre}`);

    // b) Usuario (Administrador)
    const usuario = await Usuario.create({
      gimnasio_id: gimnasio.id,
      nombre: 'Administrador Demo',
      email: `admin_${timestamp}@sparta.com`,
      password: '$2a$10$hashedpasswordforexampletest123',
      rol: 'admin',
      cuenta_activa: true,
    });
    console.log(`   [OK] Usuario creado: ID ${usuario.id} (${usuario.email})`);

    // c) Plan
    const plan = await Plan.create({
      gimnasio_id: gimnasio.id,
      nombre: 'Mensualidad Estándar',
      dias_duracion: 30,
      precio: 450.0,
      activo: true,
    });
    console.log(`   [OK] Plan creado: ID ${plan.id} (${plan.nombre} - $${plan.precio})`);

    // d) Producto
    const producto = await Producto.create({
      gimnasio_id: gimnasio.id,
      nombre: 'Proteína Whey 1kg',
      precio: 35.0,
      stock: 10,
      activo: true,
    });
    console.log(`   [OK] Producto creado: ID ${producto.id} (${producto.nombre} - Stock: ${producto.stock})`);

    // e) Socio
    const socio = await Socio.create({
      gimnasio_id: gimnasio.id,
      nombre: 'Juan Pérez',
      telefono: '555-9876543',
      token_qr: `QR_TEST_${timestamp}`,
      fecha_vencimiento: '2026-09-30',
      estado: 'activo',
    });
    console.log(`   [OK] Socio creado: ID ${socio.id} (${socio.nombre})`);

    // f) Ventas abiertas (corte_id: null)
    const ventaMembresia = await Venta.create({
      gimnasio_id: gimnasio.id,
      corte_id: null,
      tipo: 'membresia',
      concepto: 'Membresía Mensual Juan Pérez',
      monto: 450.0,
      metodo_pago: 'efectivo',
    });

    const ventaProducto = await Venta.create({
      gimnasio_id: gimnasio.id,
      corte_id: null,
      tipo: 'producto',
      concepto: '1x Proteína Whey 1kg',
      monto: 35.0,
      metodo_pago: 'transferencia',
    });
    console.log(`   [OK] 2 Ventas abiertas registradas (ID ${ventaMembresia.id}, ID ${ventaProducto.id})`);

    // g) Corte de Caja
    const totalEfectivo = 450.0;
    const totalTransferencia = 35.0;
    const totalGeneral = totalEfectivo + totalTransferencia;

    const corte = await CorteCaja.create({
      gimnasio_id: gimnasio.id,
      total_efectivo: totalEfectivo,
      total_transferencia: totalTransferencia,
      total_general: totalGeneral,
      notas: 'Corte de prueba del turno vespertino',
    });
    console.log(`   [OK] Corte de Caja creado: ID ${corte.id} (Total: $${corte.total_general})`);

    // h) Cierre de Turno: Asignar ventas al corte
    const [ventasActualizadas] = await Venta.update(
      { corte_id: corte.id },
      {
        where: {
          gimnasio_id: gimnasio.id,
          corte_id: null,
        },
      }
    );
    console.log(`   [OK] Cierre de turno: ${ventasActualizadas} ventas asociadas al corte.`);

    // -------------------------------------------------------------------------
    // 3. PRUEBA DE ASOCIACIONES (EAGER LOADING / INCLUDE)
    // -------------------------------------------------------------------------
    console.log('\n4️⃣  Validando asociaciones y Eager Loading...');

    // Consulta del Gimnasio con todas sus entidades vinculadas
    const gymConsultado = await Gimnasio.findByPk(gimnasio.id, {
      include: [
        { model: Usuario, as: 'usuarios' },
        { model: Plan, as: 'planes' },
        { model: Producto, as: 'productos' },
        { model: Socio, as: 'socios' },
        { model: CorteCaja, as: 'cortes' },
        { model: Venta, as: 'ventas' },
      ],
    });

    if (!gymConsultado) {
      throw new Error('No se encontró el gimnasio consultado con include.');
    }

    console.log(`   [OK] Gimnasio -> Usuarios incluidos: ${gymConsultado.usuarios.length}`);
    console.log(`   [OK] Gimnasio -> Planes incluidos: ${gymConsultado.planes.length}`);
    console.log(`   [OK] Gimnasio -> Productos incluidos: ${gymConsultado.productos.length}`);
    console.log(`   [OK] Gimnasio -> Socios incluidos: ${gymConsultado.socios.length}`);
    console.log(`   [OK] Gimnasio -> Cortes incluidos: ${gymConsultado.cortes.length}`);
    console.log(`   [OK] Gimnasio -> Ventas incluidas: ${gymConsultado.ventas.length}`);

    // Consulta del Corte de Caja con sus Ventas asociadas
    const corteConsultado = await CorteCaja.findByPk(corte.id, {
      include: [{ model: Venta, as: 'ventas' }],
    });

    console.log(`   [OK] CorteCaja -> Ventas asociadas incluidas: ${corteConsultado.ventas.length}`);
    if (corteConsultado.ventas.length !== 2) {
      throw new Error(`Se esperaban 2 ventas asociadas al corte, se obtuvieron ${corteConsultado.ventas.length}`);
    }

    // Consulta inversa: Venta pertenece a Gimnasio y CorteCaja
    const ventaConsultada = await Venta.findByPk(ventaMembresia.id, {
      include: [
        { model: Gimnasio, as: 'gimnasio' },
        { model: CorteCaja, as: 'corte' },
      ],
    });

    console.log(`   [OK] Venta -> Gimnasio vinculado: ${ventaConsultada.gimnasio.nombre}`);
    console.log(`   [OK] Venta -> Corte vinculado ID: ${ventaConsultada.corte.id}`);

    console.log('\n===============================================================');
    console.log('🎉 TODAS LAS PRUEBAS DE MODELOS Y ASOCIACIONES PASARON CON ÉXITO');
    console.log('===============================================================\n');
  } catch (error) {
    console.error('\n❌ ERROR DURANTE LA EJECUCIÓN DE PRUEBAS:');
    console.error('Mensaje:', error.message);
    if (error.errors) {
      error.errors.forEach((err) => console.error(` - Validación: ${err.message}`));
    }
    if (error.original) {
      console.error('Detalle PostgreSQL:', error.original.message);
    }
    process.exitCode = 1;
  } finally {
    console.log('🔒 Cerrando conexión a PostgreSQL...');
    await sequelize.close();
    console.log('👋 Proceso finalizado.');
  }
}

ejecutarPruebaModelos();
