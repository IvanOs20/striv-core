# STRYV API — Multi-Tenant SaaS Platform for Gym Management

Bienvenido a la documentación oficial del backend de **STRYV**, una solución integral y de nivel empresarial diseñada para la gestión, control operativo y comercialización multi-inquilino (*Multi-Tenant*) de centros deportivos y cadenas de gimnasios.

---

## 1. Descripción General del Sistema

El backend de **STRYV** está estructurado bajo una arquitectura monolítica modular escalable en capas, orientada a servicios RESTful con aislamiento lógico estricto por `gimnasio_id`. Incorpora un motor de control de suscripciones SaaS con intercepción automática por estado y fecha de corte, una terminal de punto de venta (POS) optimizada para alta concurrencia financiera y un subsistema de credenciales digitales consultables mediante códigos QR seguros.

### Capacidades Principales:
- **Aislamiento Multi-Tenant Estricto:** Cada consulta de negocio está vinculada al tenant autenticado, impidiendo cualquier acceso o fuga cruzada de información (*Anti-IDOR*).
- **Control de Suscripciones SaaS:** Middleware centralizado (`verificarSaaS`) que suspende automáticamente las operaciones administrativas y de mostrador ante mora o expiración de contrato.
- **Terminal POS de Alta Concurrencia:** Control transaccional ACID con bloqueo pesimista de fila (`SELECT ... FOR UPDATE`) para evitar sobreventas e inventario negativo.
- **Onboarding Transaccional Seguro:** Flujos de activación de cuentas e invitaciones de personal con tokens criptográficos de alta entropía y plantillas de correo responsivas vía Resend.
- **Carnet Digital Público:** Endpoint de solo lectura de alta velocidad para validación instantánea de membresías de socios mediante escaneo QR.

---

## 2. Stack Tecnológico

| Capa / Componente | Tecnología | Propósito |
| :--- | :--- | :--- |
| **Core Engine** | **Node.js (v20+)** & **Express (v5)** | Entorno de ejecución asíncrono y framework HTTP de alto rendimiento. |
| **ORM & Base de Datos** | **Sequelize ORM (v6)** & **PostgreSQL (v15+)** | Mapeo objeto-relacional con soporte para transacciones ACID, UUIDs y dialecto Postgres. |
| **Seguridad Criptográfica** | **JSON Web Tokens (jsonwebtoken)** | Emisión y validación de credenciales de sesión en cabeceras `Bearer`. |
| **Hashing & CSPRNG** | **bcryptjs (10 rounds)** & **crypto (Node.js)** | Hashing seguro de contraseñas y generación de tokens de un solo uso de 256 bits. |
| **Hardening Perimetral** | **Helmet** & **Express-Rate-Limit** | Blindaje de cabeceras HTTP y protección anti-fuerza bruta / DoS. |
| **Servicios de Correo** | **Resend API** | Envío de correos transaccionales con diseño corporativo STRYV. |

---

## 3. Arquitectura de Seguridad y Hardening

### A. Aislamiento Multi-Tenant (Anti-IDOR)
El identificador de inquilino (`gimnasio_id`) **nunca se toma de los parámetros de la URL ni del cuerpo de la solicitud (`req.body`)**. Es inyectado exclusivamente en el contexto del request (`req.gimnasio_id`) por los middlewares de autenticación tras verificar la firma criptográfica del token JWT. Todas las operaciones de lectura, inserción, actualización y borrado filtran forzosamente por este identificador.

### B. Matriz de Control de Acceso Basado en Roles (RBAC)
El sistema implementa 4 niveles jerárquicos de acceso con middlewares dedicados:

```
                  ┌────────────────────────┐
                  │    STRYV API Router    │
                  └───────────┬────────────┘
                              │
       ┌──────────────────────┼──────────────────────┐
       │                      │                      │
┌──────▼───────┐       ┌──────▼───────┐       ┌──────▼───────┐
│ /superadmin  │       │    /admin    │       │  /recepcion  │
│ [authSuper]  │       │ [authAdmin]  │       │[authRecepcion│
└──────────────┘       └──────┬───────┘       └──────┬───────┘
                              │                      │
                              └──────────┬───────────┘
                                         │
                               ┌─────────▼─────────┐
                               │   verificarSaaS   │
                               └───────────────────┘
```

1. **`superadmin`:** Propietario de la plataforma SaaS. Acceso global para dar de alta nuevos gimnasios, monitorear métricas globales, suspender tenants y renovar suscripciones.
2. **`admin`:** Dueño o administrador del gimnasio. Acceso al dashboard gerencial, gestión de catálogo (planes y productos), control de inventario, baja de socios, historial de cortes y CRUD de recepcionistas.
3. **`recepcion`:** Personal operativo de mostrador. Búsqueda y registro de socios, cobro de membresías, venta de productos, cobro de visitas y ejecución del corte diario de caja.
4. **`public (socio)`:** Acceso público de solo lectura para consulta de carnet digital mediante `token_qr` criptográfico.

### C. Concurrencia Financiera y Control de Inventario
- **Venta de Productos:** La operación `venderProducto` ejecuta un bloqueo de fila pesimista (`{ lock: true }` $\rightarrow$ `SELECT ... FOR UPDATE`) dentro de una transacción Sequelize. Si múltiples terminales intentan vender la última unidad al mismo milisegundo, la base de datos procesa en orden serializado, evitando inventario negativo o ventas fantasmas.
- **Arqueo y Cierre de Caja:** La operación `cerrarCorteCaja` agrupa y totaliza las ventas con `corte_id IS NULL` dentro de una transacción atómica, generando el registro inmutable `CorteCaja` y vinculando todas las ventas antes de confirmar el commit.

### D. Políticas Perimetrales y Resiliencia
- **Cabeceras Seguras:** `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })` activo en toda la aplicación.
- **CORS Adaptativo:** Normaliza `FRONTEND_URL` removiendo barras finales accidentales y bloquea cualquier origen no autorizado en modo producción (`NODE_ENV === 'production'`).
- **Rate Limiting:** 
  - General: 300 peticiones / 15 min por IP en `/api/*`.
  - Autenticación: 10 peticiones / 15 min por IP en `/api/auth/*` (protección contra ataques de diccionario y saturación de API en Resend).
- **Supresión de Stack Traces:** El middleware global `errorHandler` oculta nombres de esquemas, tablas, errores SQL y trazas internas cuando `NODE_ENV === 'production'`.

---

## 4. Modelo de Datos y Entidades

```mermaid
erDiagram
    GIMNASIO ||--o{ USUARIO : "tiene"
    GIMNASIO ||--o{ PLAN : "ofrece"
    GIMNASIO ||--o{ PRODUCTO : "vende"
    GIMNASIO ||--o{ SOCIO : "registra"
    GIMNASIO ||--o{ CORTE_CAJA : "genera"
    GIMNASIO ||--o{ VENTA : "registra"
    CORTE_CAJA ||--o{ VENTA : "agrupa"

    GIMNASIO {
        UUID id PK
        STRING nombre
        STRING telefono
        STRING estado_saas
        DATEONLY fecha_corte
    }
    USUARIO {
        UUID id PK
        UUID gimnasio_id FK
        STRING nombre
        STRING email UK
        STRING password
        STRING rol
        BOOLEAN cuenta_activa
        STRING token_activacion
        STRING reset_password_token
        DATE reset_password_expires
    }
    PLAN {
        UUID id PK
        UUID gimnasio_id FK
        STRING nombre
        INTEGER dias_duracion
        DECIMAL precio
        BOOLEAN activo
    }
    PRODUCTO {
        UUID id PK
        UUID gimnasio_id FK
        STRING nombre
        DECIMAL precio
        INTEGER stock
        BOOLEAN activo
    }
    SOCIO {
        UUID id PK
        UUID gimnasio_id FK
        STRING nombre
        STRING telefono
        STRING token_qr UK
        DATEONLY fecha_vencimiento
        STRING estado
    }
    CORTE_CAJA {
        UUID id PK
        UUID gimnasio_id FK
        DECIMAL total_efectivo
        DECIMAL total_transferencia
        DECIMAL total_general
        TEXT notas
    }
    VENTA {
        UUID id PK
        UUID gimnasio_id FK
        UUID corte_id FK
        STRING tipo
        STRING concepto
        DECIMAL monto
        STRING metodo_pago
    }
```

---

## 5. Catálogo de Endpoints de la API

### 5.1. Autenticación y Onboarding (`/api/auth`)
| Método | Endpoint | Middleware Protector | Descripción |
| :---: | :--- | :---: | :--- |
| `POST` | `/api/auth/login` | `limiterAuth` | Inicio de sesión unificado por email y contraseña. Retorna JWT Bearer. |
| `POST` | `/api/auth/activar-cuenta` | `limiterAuth` | Configura contraseña y activa una cuenta nueva mediante token criptográfico. |
| `POST` | `/api/auth/olvido-password` | `limiterAuth` | Genera token de recuperación con TTL de 24h y despacha correo con Resend. |
| `POST` | `/api/auth/cambiar-password` | `limiterAuth` | Actualiza la contraseña utilizando el token de recuperación recibido por email. |
| `GET` | `/api/auth/perfil` | `authAdmin` | Consulta los datos y gimnasio del usuario en sesión. |

### 5.2. Super Administrador SaaS (`/api/superadmin`)
| Método | Endpoint | Middleware Protector | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/superadmin/dashboard` | `authSuperAdmin` | Métricas globales del SaaS: totales de clientes, activos, suspendidos y alertas de corte. |
| `GET` | `/api/superadmin/gimnasios` | `authSuperAdmin` | Lista todos los gimnasios registrados con conteo en tiempo real de socios (`total_socios`). |
| `GET` | `/api/superadmin/gimnasios/:id` | `authSuperAdmin` | Detalle exhaustivo de un tenant con sus administradores, planes e inventario. |
| `POST` | `/api/superadmin/gimnasios` | `authSuperAdmin` | Alta transaccional de un nuevo gimnasio y envío de invitación por correo a su administrador. |
| `PATCH` | `/api/superadmin/gimnasios/:id/estado` | `authSuperAdmin` | Bloqueo o desbloqueo manual e inmediato de un gimnasio (`activo` / `suspendido`). |
| `POST` | `/api/superadmin/gimnasios/:id/renovar` | `authSuperAdmin` | Extiende la fecha de corte sumando días de servicio y reactiva el gimnasio. |

### 5.3. Panel Administrativo (`/api/admin`)
| Método | Endpoint | Middleware Protector | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/admin/dashboard` | `authAdmin, verificarSaaS` | Métricas en tiempo real: ventas abiertas de caja, conteo de socios vigentes y productos bajos. |
| `GET` | `/api/admin/planes` | `authAdmin, verificarSaaS` | Listado de todos los planes de membresía del gimnasio. |
| `POST` | `/api/admin/planes` | `authAdmin, verificarSaaS` | Registra un nuevo plan con precio y días de vigencia. |
| `PUT` | `/api/admin/planes/:id` | `authAdmin, verificarSaaS` | Actualiza el nombre, duración o precio de un plan. |
| `PATCH` | `/api/admin/planes/:id/estado` | `authAdmin, verificarSaaS` | Activa o desactiva un plan de membresía. |
| `DELETE` | `/api/admin/planes/:id` | `authAdmin, verificarSaaS` | Elimina un plan definitivamente de la base de datos. |
| `GET` | `/api/admin/productos` | `authAdmin, verificarSaaS` | Lista de productos e inventario disponible. |
| `POST` | `/api/admin/productos` | `authAdmin, verificarSaaS` | Da de alta un nuevo producto con stock y precio. |
| `PUT` | `/api/admin/productos/:id` | `authAdmin, verificarSaaS` | Modifica datos o reabastece el stock de un producto. |
| `PATCH` | `/api/admin/productos/:id/estado` | `authAdmin, verificarSaaS` | Activa o desactiva un producto del mostrador. |
| `DELETE` | `/api/admin/productos/:id` | `authAdmin, verificarSaaS` | Elimina un producto del catálogo. |
| `GET` | `/api/admin/recepcionistas` | `authAdmin, verificarSaaS` | Lista de recepcionistas registrados en el gimnasio. |
| `POST` | `/api/admin/recepcionistas` | `authAdmin, verificarSaaS` | Da de alta a un recepcionista y envía invitación de activación vía correo. |
| `PUT` | `/api/admin/recepcionistas/:id` | `authAdmin, verificarSaaS` | Edita nombre o email de un recepcionista. |
| `PATCH` | `/api/admin/recepcionistas/:id/estado` | `authAdmin, verificarSaaS` | Habilita o revoca el acceso al sistema de un recepcionista. |
| `DELETE` | `/api/admin/recepcionistas/:id` | `authAdmin, verificarSaaS` | Elimina la cuenta de un recepcionista. |
| `GET` | `/api/admin/socios` | `authAdmin, verificarSaaS` | Listado general de socios con filtros por estado y buscador. |
| `PATCH` | `/api/admin/socios/:id/baja` | `authAdmin, verificarSaaS` | Da de baja a un socio de forma administrativa. |
| `GET` | `/api/admin/cortes` | `authAdmin, verificarSaaS` | Historial congelado de cortes de caja con filtro de fechas. |
| `GET` | `/api/admin/cortes/:id` | `authAdmin, verificarSaaS` | Detalle financiero de un corte y desglose de sus ventas asociadas. |

### 5.4. Terminal de Mostrador y Recepción (`/api/recepcion`)
| Método | Endpoint | Middleware Protector | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/recepcion/catalogos` | `authRecepcion, verificarSaaS` | Catálogo rápido de planes activos y productos con stock $>0$. |
| `GET` | `/api/recepcion/socios/buscar` | `authRecepcion, verificarSaaS` | Búsqueda rápida por nombre, teléfono o escaneo directo de carnet QR. |
| `POST` | `/api/recepcion/socios/nuevo` | `authRecepcion, verificarSaaS` | Transacción: crea al socio, genera su `token_qr` y registra la venta de su plan. |
| `POST` | `/api/recepcion/socios/:id/renovar` | `authRecepcion, verificarSaaS` | Transacción: extiende la fecha de vencimiento y registra la venta de membresía. |
| `POST` | `/api/recepcion/socios/:id/visita` | `authRecepcion, verificarSaaS` | Cobro de visita diaria a un socio vencido (sin alterar fecha de vencimiento). |
| `POST` | `/api/recepcion/visita-general` | `authRecepcion, verificarSaaS` | Cobro de pase por día a un cliente general no registrado. |
| `POST` | `/api/recepcion/vender-producto` | `authRecepcion, verificarSaaS` | Transacción pesimista: descuenta stock con `{ lock: true }` y crea la venta. |
| `GET` | `/api/recepcion/corte/resumen` | `authRecepcion, verificarSaaS` | Resumen contable de ventas abiertas en mostrador (efectivo vs transferencia). |
| `POST` | `/api/recepcion/corte/cerrar` | `authRecepcion, verificarSaaS` | Transacción: congela ventas abiertas, crea `CorteCaja` y resetea mostrador a \$0.00. |

### 5.5. Consulta Pública y Carnet Digital (`/api/public`)
| Método | Endpoint | Middleware Protector | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/public/socio/:token_qr` | *Ninguno (Público)* | Retorna estado de vigencia, días restantes y carnet digital del socio. Solo lectura. |

### 5.6. Monitoreo de Salud (`/api/health`)
| Método | Endpoint | Middleware Protector | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/health` | *Ninguno (Público)* | Comprobación de estado y conectividad viva con la base de datos PostgreSQL. |

---

## 6. Variables de Entorno (.env)

Crea un archivo `.env` en la raíz del proyecto tomando como plantilla `.env.example`:

```env
# Configuración del Servidor
PORT=4000
NODE_ENV=development

# Conexión a Base de Datos PostgreSQL (Desarrollo Local)
DB_HOST=localhost
DB_PORT=5432
DB_NAME=Data_gyms
DB_USER=postgres
DB_PASSWORD=tu_password_local

# Conexión Única para Hosting Cloud (Render / Railway / Supabase / Neon)
# Si está definida, tiene prioridad absoluta sobre las variables DB_* individuales
DATABASE_URL=postgresql://usuario:password@host.cloud.internal:5432/dbname

# Seguridad Criptográfica JWT
JWT_SECRET=super_secret_jwt_key_saas_gyms_2026_minimo_32_caracteres
JWT_EXPIRES_IN=7d

# Entorno Frontend y CORS
FRONTEND_URL=http://localhost:5173

# Servicio Transaccional de Correos (Resend)
RESEND_API_KEY=re_tu_api_key_de_resend
EMAIL_FROM=STRYV <onboarding@resend.dev>

# Credenciales para Seeder Inicial de Super Admin
SUPERADMIN_EMAIL=superadmin@saas.com
SUPERADMIN_PASSWORD=Admin12345*
```

---

## 7. Puesta en Marcha y Despliegue Cloud

### 7.1. Inicialización en Desarrollo Local
1. Clonar el repositorio y acceder a la carpeta del backend:
   ```bash
   cd gym-backend
   ```
2. Instalar dependencias del proyecto:
   ```bash
   npm install
   ```
3. Configurar el archivo `.env` con las credenciales locales de PostgreSQL.
4. Inicializar el usuario Super Administrador del SaaS:
   ```bash
   npm run seed:superadmin
   ```
5. Iniciar el servidor en modo desarrollo con recarga automática:
   ```bash
   npm run dev
   ```
   El servidor estará escuchando en `http://localhost:4000`.

---

### 7.2. Despliegue en Plataformas Cloud (Render, Railway, Supabase)
El backend está certificado y preparado para despliegues contenerizados y servicios administrados:

1. **Conexión Dual y SSL Cloud:**
   - La arquitectura de base de datos en [`src/config/database.js`](file:///c:/Users/ivanc/OneDrive/Documentos/Gyms/gym-backend/src/config/database.js) detecta automáticamente la variable `DATABASE_URL`.
   - Activa automáticamente `dialectOptions.ssl: { require: true, rejectUnauthorized: false }` cuando `NODE_ENV === 'production'`.
2. **Modo Producción Seguro:**
   - En producción, `sequelize.sync({ alter: true })` se desactiva en [`src/server.js`](file:///c:/Users/ivanc/OneDrive/Documentos/Gyms/gym-backend/src/server.js) para garantizar que el servidor solo ejecute `sequelize.authenticate()`, evitando bloqueos de esquemas (*table locks*) o colisiones en despliegues con múltiples réplicas.
3. **Comando de Inicio (Start Command):**
   ```bash
   npm start
   ```
4. **Comando de Build / Post-Deploy:**
   ```bash
   npm install && npm run seed:superadmin
   ```
