require('dotenv').config();
const http   = require('http');
const { Server } = require('socket.io');
const app    = require('./app');
const { validarTokenAcceso } = require('./services/sesion.service');

const PORT   = process.env.PORT || 4000;
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: (process.env.FRONTEND_URL || 'http://localhost:5173')
      .split(',').map(s => s.trim()),
    credentials: true,
  },
});

// Mapa userId → Set de socketIds (un usuario puede tener varias pestañas)
const userSockets = new Map();

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('No autorizado'));
  try {
    socket.data.user = await validarTokenAcceso(token);
    next();
  } catch {
    next(new Error('Token inválido'));
  }
});

io.on('connection', (socket) => {
  const { id: userId, rol, nombre } = socket.data.user;

  if (!userSockets.has(userId)) userSockets.set(userId, new Set());
  userSockets.get(userId).add(socket.id);

  // Emitir a todos los sockets de un rol específico
  socket.on('disconnect', () => {
    const set = userSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) userSockets.delete(userId);
    }
  });
});

// Helper: emitir evento a todos los usuarios con cierto rol
function emitToRoles(roles, event, data) {
  for (const [, sockets] of userSockets) {
    for (const socketId of sockets) {
      const s = io.sockets.sockets.get(socketId);
      if (s && roles.includes(s.data.user.rol)) {
        s.emit(event, data);
      }
    }
  }
}

// Helper: emitir a todos los sockets de un usuario
function emitToUser(userId, event, data) {
  const sockets = userSockets.get(userId);
  if (sockets) {
    for (const socketId of sockets) {
      io.to(socketId).emit(event, data);
    }
  }
}

// Helper: desconectar todos los sockets de un usuario (sesiones cerradas)
function cerrarSockets(userId) {
  for (const socketId of [...(userSockets.get(userId) || [])]) {
    io.sockets.sockets.get(socketId)?.disconnect(true);
  }
}

// Exportar para usar en controllers
app.set('cerrarSockets', cerrarSockets);
app.set('io', io);
app.set('emitToRoles', emitToRoles);
app.set('emitToUser', emitToUser);

server.listen(PORT, () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});

const db = require('./db');

// ── Desconectar sockets de sesiones cerradas desde fuera (script de recuperación) ──
setInterval(() => {
  if (!userSockets.size) return;
  db.query('SELECT id, sesion_version FROM usuarios WHERE id IN (?)', [[...userSockets.keys()]], (err, rows) => {
    if (err) return;
    const versiones = new Map(rows.map((r) => [r.id, r.sesion_version]));
    for (const socket of io.sockets.sockets.values()) {
      const { id, sv } = socket.data.user;
      if ((sv || 0) !== versiones.get(id)) socket.disconnect(true);
    }
  });
}, 60 * 1000);

// ── Auto-liberar órdenes reservadas por más de 15 minutos ─────────────────
setInterval(() => {
  db.query(
    `UPDATE orden_checklist
     SET estado = 'libre', usuario_id = NULL, fecha_registro = NULL, checklist_id = NULL
     WHERE estado = 'reservado'
       AND fecha_registro < DATE_SUB(NOW(), INTERVAL 15 MINUTE)`,
    (err, result) => {
      if (err) return;
      if (result && result.affectedRows > 0)
        console.log(`[orden_checklist] Auto-liberadas ${result.affectedRows} órdenes expiradas.`);
    }
  );
}, 60 * 1000);