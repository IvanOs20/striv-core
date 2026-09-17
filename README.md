# STRYV Core Backend API

[![Node.js](https://img.shields.io/badge/Node.js-v20+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-v5.2-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-v15+-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Sequelize](https://img.shields.io/badge/Sequelize-v6.37-52B0E7?style=for-the-badge&logo=sequelize&logoColor=white)](https://sequelize.org/)
[![JWT](https://img.shields.io/badge/JWT-Split_Token_Auth-FF5722?style=for-the-badge&logo=jsonwebtokens&logoColor=white)](https://jwt.io/)
[![Render](https://img.shields.io/badge/Render-Cloud_Service-46E3B7?style=for-the-badge&logo=render&logoColor=white)](https://render.com/)
[![Resend](https://img.shields.io/badge/Resend-Transactional_Email-000000?style=for-the-badge&logo=resend&logoColor=white)](https://resend.com/)
[![Helmet](https://img.shields.io/badge/Helmet-Security_Hardened-F7DF1E?style=for-the-badge&logo=securityscorecard&logoColor=black)](https://helmetjs.github.io/)

Motor backend multi-tenant de alto rendimiento y resiliencia transaccional, diseñado para la gestión integral, facturación de mostrador (POS), control de acceso y comercialización SaaS de centros deportivos y cadenas fitness.

---

## 1. Arquitectura de Autenticación Dividida (Split Token)

Para mitigar riesgos de almacenamiento inseguro en cliente (*OWASP CS-01: Insecure Data Storage*) e inmunizar la plataforma contra ataques de extracción de tokens vía Cross-Site Scripting (XSS), STRYV implementa una **Arquitectura de Token Dividido**:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        SPLIT TOKEN ARCHITECTURE LIFECYCLE                              │
├────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                        │
│  [ CLIENTE WEB: https://striv.site ]                                                   │
│      │                                                                                 │
│      │ 1. POST /api/auth/login { email, password }                                     │
│      ▼                                                                                 │
│  [ SERVIDOR STRYV: https://api.striv.site ]                                            │
│      │                                                                                 │
│      ├──► Genera Access Token (15 min) ────► Retorna en JSON Body                      │
│      │                                       (Memoria volátil de React / Pinia)        │
│      │                                                                                 │
│      └──► Genera Refresh Token (7 días) ───► Inyecta Cookie HttpOnly First-Party       │
│                                              (domain: .striv.site, secure, lax, path:/)│
│                                                                                        │
│  [ OPERACIONES DE NEGOCIO ]                                                            │
│      │                                                                                 │
│      ├──► Peticiones API ──► Authorization: Bearer <AccessToken>                       │
│      │                                                                                 │
│      └──► AccessToken Expirado (401) ──► POST /api/auth/refresh (Cookie Automática)    │
│                                              │                                         │
│                                              ▼                                         │
│                                         Nuevo Access Token (15m) emitido en caliente   │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

### Características de los Tokens:
* **Access Token (Corta Duración - 15 minutos):** 
  Firmado con `JWT_SECRET`. Viaja exclusivamente en la cabecera estándar `Authorization: Bearer <token>` y reside en la memoria volátil de la aplicación frontend (no en `localStorage`).
* **Refresh Token (Larga Duración - 7 días):**
  Firmado con `JWT_REFRESH_SECRET`. Almacenado en una cookie con directivas de seguridad bancaria:
  ```javascript
  {
    httpOnly: true,                                       // Inmune a lectura por JavaScript (document.cookie)
    secure: process.env.NODE_ENV === 'production',        // Solo viaja sobre túnel cifrado HTTPS en producción
    sameSite: 'lax',                                      // Mitiga CSRF manteniendo compatibilidad First-Party
    domain: process.env.NODE_ENV === 'production' ? '.striv.site' : undefined, // Compartida entre subdominios
    maxAge: 7 * 24 * 60 * 60 * 1000,                      // 7 días de ciclo de vida
    path: '/'
  }
  ```

### Endpoints del Ciclo de Sesión:
1. `POST /api/auth/login`: Emisión simultánea de `accessToken` (JSON) y cookie `refreshToken`.
2. `POST /api/auth/refresh`: Valida la cookie entrante, comprueba el estado activo del usuario y de la suscripción SaaS en PostgreSQL, y emite un `accessToken` fresco.
3. `POST /api/auth/logout`: Destruye inmediatamente la cookie en el cliente mediante `res.clearCookie`.

---

## 2. Aislamiento Multi-Tenant y Seguridad Anti-IDOR

El sistema opera bajo un modelo de **Base de Datos Compartida con Aislamiento Lógico Estricto (Shared Database, Pooled Isolation)**:

* **Inmutabilidad del Contexto de Tenant:**  
  El identificador del gimnasio (`gimnasio_id`) **jamás se extrae de `req.body` ni de `req.params`**. Es inyectado estrictamente en el contexto del request (`req.gimnasio_id`) tras verificar la firma criptográfica del JWT en los middlewares de autenticación.
* **Consultas Defensivas Compuestas:**  
  Cada consulta de lectura, modificación o eliminación en Sequelize aplica forzosamente el predicado del inquilino autenticado:
  ```javascript
  // Imposibilita técnicamente ataques IDOR / Broken Object Level Authorization
  const socio = await Socio.findOne({
    where: { 
      id: req.params.id, 
      gimnasio_id: req.gimnasio_id 
    }
  });
  ```
  Si un usuario del Gimnasio "A" intenta manipular un recurso del Gimnasio "B", la consulta devuelve `null`, resultando en una respuesta `404 Not Found`.

---

## 3. Kill-Switch SaaS en Tiempo Real

El middleware de control de suscripción [`verificarSaaS.js`](file:///c:/Users/ivanc/OneDrive/Documentos/Gyms/gym-backend/src/middlewares/verificarSaaS.js) actúa como un cortafuegos en caliente:

```mermaid
sequenceDiagram
    autonumber
    actor Terminal as Recepcionista / Administrador
    participant API as STRYV Backend API
    participant DB as PostgreSQL Database
    
    Terminal->>API: POST /api/recepcion/vender-producto (Bearer AccessToken)
    API->>API: authRecepcion (Verifica firma JWT)
    API->>DB: verificarSaaS (SELECT estado_saas, fecha_corte FROM gimnasios)
    alt Gimnasio Suspendido o Vencido
        DB-->>API: estado_saas = 'suspendido' o fecha_corte < HOY
        API-->>Terminal: 403 Forbidden { ok: false, bloqueado_por_saas: true }
    else Gimnasio Activo
        DB-->>API: estado_saas = 'activo' y fecha_corte >= HOY
        API->>DB: Ejecuta transacción de venta
        API-->>Terminal: 201 Created { ok: true }
    end
```

* **Latencia Cero:** La suspensión aplicada por el SuperAdmin (`estado_saas = 'suspendido'` o expiración de `fecha_corte`) bloquea inmediatamente las operaciones en la siguiente petición HTTP, sin depender de la expiración de tokens en cliente.

---

## 4. Integridad Transaccional y Bloqueo Pesimista (ACID)

Para garantizar consistencia absoluta en escenarios de alta concurrencia:

* **Control de Inventario sin Condiciones de Carrera:**  
  La venta de productos en mostrador aplica bloqueo pesimista de fila (`SELECT ... FOR UPDATE` mediante `{ lock: true }` en Sequelize) dentro de una transacción gestionada:
  ```javascript
  const producto = await Producto.findOne({
    where: { id: producto_id, gimnasio_id: gimnasioId, activo: true },
    transaction: t,
    lock: true, // Bloqueo exclusivo a nivel de fila en PostgreSQL
  });
  ```
* **Cierre de Turno y Arqueo Blindado:**  
  El arqueo de caja (`cerrarCorteCaja`) agrupa atómicamente todas las ventas abiertas (`corte_id IS NULL`), crea el registro inmutable `CorteCaja` y actualiza los punteros en un único commit.
* **Mutación de Gimnasio y Administrador Atómica:**  
  El endpoint `PUT /api/superadmin/gimnasios/:id` actualiza los metadatos de la sucursal (`gimnasios`) y las credenciales de su administrador (`usuarios`) bajo una única transacción con validación anticolisión de correo electrónico.

---

## 5. Modelo de Datos y Entidades

```mermaid
erDiagram
    GIMNASIO ||--o{ USUARIO : "pertenece_a"
    GIMNASIO ||--o{ PLAN : "ofrece"
    GIMNASIO ||--o{ PRODUCTO : "comercializa"
    GIMNASIO ||--o{ SOCIO : "registra"
    GIMNASIO ||--o{ CORTE_CAJA : "consolida"
    GIMNASIO ||--o{ VENTA : "registra"
    CORTE_CAJA ||--o{ VENTA : "agrupa"
    SOCIO ||--o{ VENTA : "genera"
    USUARIO ||--o{ VENTA : "procesa"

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
    SOCIO {
        UUID id PK
        UUID gimnasio_id FK
        STRING nombre
        STRING telefono
        STRING token_qr UK
        DATEONLY fecha_vencimiento
        STRING estado
    }
    VENTA {
        UUID id PK
        UUID gimnasio_id FK
        UUID socio_id FK
        UUID usuario_id FK
        UUID corte_id FK
        STRING tipo
        STRING concepto
        DECIMAL monto
        STRING metodo_pago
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
    CORTE_CAJA {
        UUID id PK
        UUID gimnasio_id FK
        DECIMAL total_efectivo
        DECIMAL total_transferencia
        DECIMAL total_general
        TEXT notas
    }
```

---

## 6. Catálogo Completo de Endpoints de la API

### 6.1. Autenticación y Sesión (`/api/auth`)
| Método | Endpoint | Protección | Descripción |
| :---: | :--- | :---: | :--- |
| `POST` | `/api/auth/login` | `limiterAuth` | Inicia sesión. Emite `accessToken` (JSON) y cookie `refreshToken`. |
| `POST` | `/api/auth/refresh` | `limiterAuth` | Refresco silencioso de Access Token vía cookie HttpOnly. |
| `POST` | `/api/auth/logout` | Público | Cierra la sesión y purga la cookie en el cliente. |
| `POST` | `/api/auth/activar-cuenta` | `limiterAuth` | Configura la contraseña inicial mediante token de onboarding. |
| `POST` | `/api/auth/olvido-password` | `limiterAuth` | Envía enlace de recuperación por email (protegido anti-enumeración). |
| `POST` | `/api/auth/cambiar-password` | `limiterAuth` | Restablece contraseña mediante token temporal de 24h. |
| `GET` | `/api/auth/perfil` | `authAdmin` | Consulta los datos y gimnasio del usuario en sesión. |

### 6.2. Super Administrador SaaS (`/api/superadmin`)
| Método | Endpoint | Protección | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/superadmin/dashboard` | `authSuperAdmin` | Métricas globales: total gimnasios, activos, suspendidos y alertas. |
| `GET` | `/api/superadmin/gimnasios` | `authSuperAdmin` | Lista todos los tenants con conteo en tiempo real de socios. |
| `GET` | `/api/superadmin/gimnasios/:id` | `authSuperAdmin` | Detalle integral de un gimnasio, administradores, planes e inventario. |
| `POST` | `/api/superadmin/gimnasios` | `authSuperAdmin` | Alta transaccional de un gimnasio y despacho de invitación por correo. |
| `PUT` | `/api/superadmin/gimnasios/:id` | `authSuperAdmin` | Actualización atómica de sucursal y administrador titular. |
| `PATCH` | `/api/superadmin/gimnasios/:id/estado` | `authSuperAdmin` | Conmuta estado (`activo` / `suspendido`) para bloqueo instantáneo. |
| `POST` | `/api/superadmin/gimnasios/:id/renovar` | `authSuperAdmin` | Extiende la fecha de corte y reactiva la suscripción. |

### 6.3. Administración de Gimnasio (`/api/admin`)
| Método | Endpoint | Protección | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/admin/dashboard` | `authAdmin, verificarSaaS` | Métricas operativas: ventas abiertas, socios vigentes y bajo stock. |
| `GET` | `/api/admin/planes` | `authAdmin, verificarSaaS` | Lista de planes de membresía del gimnasio. |
| `POST` | `/api/admin/planes` | `authAdmin, verificarSaaS` | Crea un nuevo plan de membresía. |
| `PUT` | `/api/admin/planes/:id` | `authAdmin, verificarSaaS` | Actualiza nombre, días o precio de un plan. |
| `PATCH` | `/api/admin/planes/:id/estado` | `authAdmin, verificarSaaS` | Activa o desactiva un plan del catálogo. |
| `DELETE` | `/api/admin/planes/:id` | `authAdmin, verificarSaaS` | Elimina definitivamente un plan. |
| `GET` | `/api/admin/productos` | `authAdmin, verificarSaaS` | Inventario completo de productos. |
| `POST` | `/api/admin/productos` | `authAdmin, verificarSaaS` | Registra un nuevo producto con stock inicial. |
| `PUT` | `/api/admin/productos/:id` | `authAdmin, verificarSaaS` | Actualiza precio o reabastece inventario. |
| `PATCH` | `/api/admin/productos/:id/estado` | `authAdmin, verificarSaaS` | Activa o desactiva un producto de venta. |
| `DELETE` | `/api/admin/productos/:id` | `authAdmin, verificarSaaS` | Elimina un producto del catálogo. |
| `GET` | `/api/admin/recepcionistas` | `authAdmin, verificarSaaS` | Lista del personal de recepción del gimnasio. |
| `POST` | `/api/admin/recepcionistas` | `authAdmin, verificarSaaS` | Registra recepcionista y envía invitación de activación por correo. |
| `PUT` | `/api/admin/recepcionistas/:id` | `authAdmin, verificarSaaS` | Edita nombre o email de un recepcionista. |
| `PATCH` | `/api/admin/recepcionistas/:id/estado` | `authAdmin, verificarSaaS` | Habilita o revoca el acceso de un recepcionista. |
| `DELETE` | `/api/admin/recepcionistas/:id` | `authAdmin, verificarSaaS` | Elimina un recepcionista del sistema. |
| `GET` | `/api/admin/socios` | `authAdmin, verificarSaaS` | Padrón general de socios con buscador y filtros de vigencia. |
| `PATCH` | `/api/admin/socios/:id/baja` | `authAdmin, verificarSaaS` | Da de baja administrativa a un socio. |
| `GET` | `/api/admin/cortes` | `authAdmin, verificarSaaS` | Historial de cortes de caja con filtro de fechas. |
| `GET` | `/api/admin/cortes/:id` | `authAdmin, verificarSaaS` | Detalle financiero de un corte y desglose de sus ventas. |

### 6.4. Mostrador y Punto de Venta (`/api/recepcion`)
| Método | Endpoint | Protección | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/recepcion/catalogos` | `authRecepcion, verificarSaaS` | Catálogo rápido de planes y productos disponibles para POS. |
| `GET` | `/api/recepcion/socios/buscar` | `authRecepcion, verificarSaaS` | Búsqueda por nombre, teléfono o escaneo de código QR. |
| `POST` | `/api/recepcion/socios/nuevo` | `authRecepcion, verificarSaaS` | Transacción: crea socio, token QR y cobra membresía inicial. |
| `POST` | `/api/recepcion/socios/:id/renovar` | `authRecepcion, verificarSaaS` | Transacción: extiende vigencia acumulada y registra cobro. |
| `POST` | `/api/recepcion/socios/:id/visita` | `authRecepcion, verificarSaaS` | Cobro de visita diaria a socio con membresía vencida. |
| `POST` | `/api/recepcion/visita-general` | `authRecepcion, verificarSaaS` | Cobro de pase por día a persona no registrada. |
| `POST` | `/api/recepcion/vender-producto` | `authRecepcion, verificarSaaS` | Transacción pesimista: descuenta stock con `lock: true` y registra venta. |
| `GET` | `/api/recepcion/corte/resumen` | `authRecepcion, verificarSaaS` | Balance acumulado de ventas abiertas del turno actual. |
| `POST` | `/api/recepcion/corte/cerrar` | `authRecepcion, verificarSaaS` | Transacción: congela ventas abiertas, crea `CorteCaja` y resetea mostrador. |

### 6.5. Consulta Pública y Carnet Digital (`/api/public`)
| Método | Endpoint | Protección | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/public/socio/:token_qr` | `carnetLimiter` (60 req/5m) | Visualización pública del carnet digital y estado de vigencia del socio. |

### 6.6. Monitoreo de Salud (`/api/health`)
| Método | Endpoint | Protección | Descripción |
| :---: | :--- | :---: | :--- |
| `GET` | `/api/health` | Público | Comprobación de disponibilidad de red y conectividad con PostgreSQL. |

---

## 7. Variables de Entorno e Infraestructura

El archivo `.env` en la raíz del backend debe configurarse de acuerdo a la siguiente especificación:

| Variable | Tipo | Ejemplo / Descripción |
| :--- | :---: | :--- |
| `PORT` | Number | `4000` (Puerto de escucha local). |
| `NODE_ENV` | String | `development` / `production`. |
| `DATABASE_URL` | String | `postgresql://user:pass@host:5432/dbname` (Prioridad en Cloud/Render con SSL). |
| `DB_HOST` | String | `localhost` (Host local para desarrollo). |
| `DB_PORT` | Number | `5432` (Puerto PostgreSQL). |
| `DB_NAME` | String | `Data_gyms` (Nombre de la base de datos). |
| `DB_USER` | String | `postgres` (Usuario de base de datos). |
| `DB_PASSWORD` | String | Contraseña de conexión PostgreSQL. |
| `JWT_SECRET` | String | Clave criptográfica para firma de Access Tokens (mínimo 32 caracteres). |
| `JWT_ACCESS_EXPIRES_IN`| String | `15m` (Tiempo de vida del Access Token en memoria). |
| `JWT_REFRESH_SECRET` | String | Clave criptográfica independiente para firma de Refresh Tokens en Cookie. |
| `JWT_REFRESH_EXPIRES_IN`| String | `7d` (Tiempo de vida del Refresh Token). |
| `FRONTEND_URL` | String | `https://striv.site` (Orígenes autorizados por política CORS). |
| `RESEND_API_KEY` | String | `re_xxxxxxxxxxxx` (API Key oficial de Resend). |
| `EMAIL_FROM` | String | `STRYV <soporte@striv.site>` (Remitente oficial verificado). |

### Topología de Red y Dominios:
* **Backend API:** `https://api.striv.site` (Alojado en Render con certificado SSL automático).
* **Frontend Web:** `https://striv.site` (Alojado en Vercel / Cloud).
* **Afinidad First-Party:** Al compartir el dominio raíz `.striv.site`, el transporte de credenciales con `credentials: true` y cookies `SameSite=Lax` se ejecuta sin bloqueos de cookies de terceros en navegadores modernos (Safari ITP, Chrome Privacy Sandbox, Brave).

---

## 8. Puesta en Marcha y Guía de Desarrollo

### 8.1. Instalación y Ejecución Local
1. **Clonar el repositorio:**
   ```bash
   git clone <URL_DEL_REPOSITORIO>
   cd gym-backend
   ```
2. **Instalar dependencias:**
   ```bash
   npm install
   ```
3. **Configurar el entorno:**
   ```bash
   cp .env.example .env
   # Editar .env con tus credenciales locales de PostgreSQL y llaves JWT
   ```
4. **Inicializar Super Administrador del SaaS:**
   ```bash
   npm run seed:superadmin
   ```
5. **Iniciar en modo desarrollo (con recarga en caliente):**
   ```bash
   npm run dev
   ```
   El backend estará disponible en `http://localhost:4000`.

---

### 8.2. Políticas de Seguridad de Repositorio (Pre-Commit)

> [!CAUTION]
> **Archivos Estrictamente Excluidos del Control de Versiones:**
> 1. **`.env`:** Jamás debe comitearse al repositorio. Contiene llaves maestras y contraseñas vivas de PostgreSQL.
> 2. **`src/crearSuperAdminRender.js` y `src/resetAndSeedSuperAdmin.js`:** Scripts de mantenimiento local con credenciales directas (gestionados en `.gitignore`).
> 3. **Dumps y Backups SQL (`*.sql`, `*.dump`):** No almacenar volcados de bases de datos dentro del árbol de Git.

---

## 9. Licencia

Desarrollado exclusivamente para la plataforma **STRYV SaaS**. Todos los derechos reservados.
