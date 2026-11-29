const express       = require('express');
const cors          = require('cors');
const helmet        = require('helmet');
const rateLimit     = require('express-rate-limit');
const ipWhitelist   = require('./middleware/ip-whitelist');
const auditMiddleware = require('./middleware/audit');
require('dotenv').config();

const app = express();

// ── Seguridad: cabeceras HTTP ─────────────────────────────────
app.use(helmet());

// TRUST_PROXY=0  → local/desarrollo (conexión directa)
// TRUST_PROXY=1  → servidor detrás de 1 proxy/Nginx
// TRUST_PROXY=2  → detrás de 2 proxies (ej. Nginx + Cloudflare)
const trustProxy = parseInt(process.env.TRUST_PROXY || '0', 10);
if (trustProxy > 0) app.set('trust proxy', trustProxy);

// ── Rate Limiting general: 200 req/min por usuario autenticado o IP ──
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const auth = req.headers['authorization'];
    if (auth) {
      try {
        const payload = JSON.parse(Buffer.from(auth.split('.')[1], 'base64').toString());
        if (payload?.id) return `user_${payload.id}`;
      } catch { /* usa IP */ }
    }
    return req.ip || 'unknown';
  },
  message: { message: 'Demasiadas peticiones. Espere un momento e intente nuevamente.' },
  skip: () => (process.env.NODE_ENV || 'development') === 'development',
});

const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',').map(s => s.trim()).filter(Boolean);

const isDev = (process.env.NODE_ENV || 'development') === 'development';

app.use(cors({
  origin: (origin, cb) => {
    // Allow same-origin requests (no origin header)
    if (!origin) return cb(null, true);
    // In development allow any localhost origin regardless of port
    if (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
      return cb(null, true);
    // Allow any Railway-hosted subdomain (mismo hosting del proyecto)
    if (/^https:\/\/[a-zA-Z0-9-]+\.up\.railway\.app$/.test(origin))
      return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error('Origen no permitido por CORS'));
  },
  credentials: true,
}));
app.use(ipWhitelist);
app.use(express.json({ limit: '1mb' }));
app.use(auditMiddleware);
app.use(generalLimiter);

app.use('/api/auth',            require('./routes/auth.routes'));
app.use('/api/users',           require('./routes/users.routes'));
app.use('/api/caja',            require('./routes/caja.routes'));
app.use('/api/modulos',         require('./routes/modulos.routes'));
app.use('/api/autorizaciones',  require('./routes/autorizaciones.routes'));
app.use('/api/chat',            require('./routes/chat.routes'));
app.use('/api/ip-whitelist',    require('./routes/ip-whitelist.routes'));
app.use('/api/auditoria',       require('./routes/auditoria.routes'));
app.use('/api/diputados',       require('./routes/diputados.routes'));
app.use('/api/presupuesto',     require('./routes/presupuesto.routes'));
app.use('/api/viaticos',             require('./routes/viaticos.routes'));
app.use('/api/constancias',     require('./routes/constancias.routes'));
app.use('/api/constancias-liquidacion', require('./routes/constanciasLiquidacion.routes'));
app.use('/api/ayudas',           require('./routes/ayudas.routes'));
app.use('/api/ayudas-alcaldias', require('./routes/ayudas_alcaldias.routes'));
app.use('/api/alcaldes',         require('./routes/alcaldes.routes'));
app.use('/api/proveedores',      require('./routes/proveedores.routes'));
app.use('/api/checklist',        require('./routes/checklist.routes'));
app.use('/api/orden-checklist',  require('./routes/orden_checklist.routes'));
app.use('/api/orden-sap-transferencia', require('./routes/orden_sap_transferencia.routes'));
app.use('/api/sap-transferencia', require('./routes/sap_transferencia.routes'));
app.use('/api/bodegas',          require('./routes/bodegas.routes'));
app.use('/api/fardos-confites',  require('./routes/fardos_confites.routes'));
app.use('/api/viaticos-seguridad',  require('./routes/viaticos_seguridad.routes'));
app.use('/api/censo',                    require('./routes/censo.routes'));
app.use('/api/ordenes-pago',             require('./routes/ordenes_pago.routes'));
app.use('/api/firma',                    require('./routes/firma.routes'));
app.use('/api/cumpleanos-diputados',     require('./routes/cumpleanos_diputados.routes'));
app.use('/api/beneficiarios-ayuda',      require('./routes/beneficiarios_ayuda.routes'));

// JSON mal formado: responder sin escribir el cuerpo recibido en los registros.
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Solicitud con formato inválido.' });
  }
  next(err);
});

module.exports = app;