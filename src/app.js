const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const { limiterGeneral, limiterAuth } = require('./middlewares/rateLimiter');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// Habilitar confianza en el balanceador de carga / proxy inverso de Render (1 salto)
// Permite extraer la IP real del cliente desde X-Forwarded-For y detectar HTTPS (req.secure = true)
app.set('trust proxy', 1);

// 1. Blindaje de Cabeceras de Seguridad HTTP con Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// 2. Configuración Restrictiva y Adaptativa de CORS
const frontendUrls = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',').map((url) => url.trim().replace(/\/+$/, ''))
  : [];

const defaultOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:3000',
  'https://striv.site',
  'https://www.striv.site',
  'https://striv-app.vercel.app',
  'https://api.striv.site'
];

const allowedOrigins = Array.from(new Set([...defaultOrigins, ...frontendUrls]));

const corsOptions = {
  origin: (origin, callback) => {
    // Permitir peticiones sin origin (ej. Postman, herramientas CLI o peticiones server-to-server)
    if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }
    return callback(new Error(`Origen bloqueado por política de CORS: ${origin}`));
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-terminal-token'],
  credentials: true,
};

app.use(cors(corsOptions));

// 3. Límites en los Parsers de Petición y Cookies
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));
app.use(cookieParser());

// 4. Limitadores de Tasa de Tráfico (Rate Limiting)
app.use('/api', limiterGeneral);
app.use('/api/auth', limiterAuth);

// 5. Montaje de Rutas de la API
app.use('/api/health', require('./routes/healthRoutes'));
app.use('/health', require('./routes/healthRoutes')); // Alias de comprobación rápida
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/superadmin', require('./routes/superAdminRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/recepcion', require('./routes/recepcionRoutes'));
app.use('/api/public', require('./routes/socioPublicoRoutes'));

// 6. Manejador de Rutas No Encontradas (404)
app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: 'Recurso no encontrado',
  });
});

// 7. Middleware Centralizado de Errores Global
app.use(errorHandler);

module.exports = app;
