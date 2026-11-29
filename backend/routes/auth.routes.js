const express    = require('express');
const router     = express.Router();
const rateLimit  = require('express-rate-limit');
const db         = require('../db');
const bcrypt     = require('bcryptjs');
const jwt        = require('jsonwebtoken');
const crypto     = require('crypto');
const { logEvent, getClientIP } = require('../middleware/audit');
const verifyToken = require('../middleware/auth');
const intentos    = require('../services/intentos.service');
const sesion      = require('../services/sesion.service');
const dosFactores = require('../services/dosFactores.service');
const cifrado     = require('../utils/cifrado2fa');
const dosFA       = require('../controllers/dos_factores.controller');

const limitador = (max, message, extra = {}) => rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message },
  ...extra,
});

const loginLimiter = limitador(50, 'Demasiados intentos de inicio de sesión. Intente de nuevo en 15 minutos.');
const segundoPasoLimiter = limitador(30, 'Demasiados intentos de verificación. Intente de nuevo en 15 minutos.');
// Por usuario autenticado (se aplica después de verifyToken).
const gestion2faLimiter = limitador(20, 'Demasiadas solicitudes de verificación en dos pasos. Intente en 15 minutos.', {
  keyGenerator: (req) => `usuario_${req.user.id}`,
});

async function iniciarSesion(req, res) {
  const { username, password } = req.body || {};
  const ip = getClientIP(req);

  if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
    return res.status(400).json({ message: 'Usuario y contraseña son requeridos' });
  }

  const [results] = await db.promise().query('SELECT * FROM usuarios WHERE username = ?', [username]);

  if (results.length === 0) {
    logEvent({ accion: 'LOGIN_FAIL', modulo: 'auth', detalle: `Usuario no encontrado: ${username}`, ip, resultado: 'FALLO' });
    return res.status(401).json({ message: 'Credenciales inválidas' });
  }

  const user = results[0];
  const registrar = (accion, detalle, resultado = 'FALLO') =>
    logEvent({ usuario_id: user.id, usuario_nombre: user.nombre, accion, modulo: 'auth', detalle, ip, resultado });

  if (!user.activo) {
    registrar('LOGIN_FAIL', `Usuario desactivado: ${username}`);
    return res.status(403).json({ message: 'Usuario desactivado' });
  }

  // ── Verificar bloqueo y reservar el intento ────────────────
  const intento = await intentos.reservarIntento(user.id);
  if (!intento.permitido) {
    registrar('LOGIN_BLOQUEADO', `Cuenta bloqueada: ${username}`);
    return res.status(423).json({
      message: intentos.mensajeBloqueado(intento.minRestantes),
      bloqueado: true,
      minRestantes: intento.minRestantes,
    });
  }

  const validPassword = await bcrypt.compare(password, user.password);
  if (!validPassword) {
    const { bloqueado, restantes } = await intentos.registrarFallo(user.id, intento.numero);
    if (bloqueado) {
      registrar('LOGIN_BLOQUEADO', `Cuenta bloqueada tras ${intentos.MAX_INTENTOS} intentos fallidos`);
      return res.status(423).json({
        message: intentos.mensajeRecienBloqueado(),
        bloqueado: true,
        minRestantes: intentos.BLOQUEO_MIN,
      });
    }
    registrar('LOGIN_FAIL', `Contraseña incorrecta (intento ${intento.numero}/${intentos.MAX_INTENTOS})`);
    return res.status(401).json({ message: `Credenciales inválidas. ${intentos.mensajeRestantes(restantes)}` });
  }

  // ── Con 2FA activo todavía no se crea la sesión ────────────
  const segundoFactor = await dosFactores.obtenerEstado(user.id);
  if (segundoFactor?.activo) {
    // La contraseña correcta no reinicia el contador de intentos.
    await intentos.devolverIntento(user.id);
    if (!cifrado.claveConfigurada()) {
      console.error('[auth] Usuario con 2FA activo y TOTP_ENC_KEY sin configurar');
      return res.status(503).json({ message: 'La verificación en dos pasos no está disponible. Contacte al administrador.' });
    }
    return res.json({
      requiere2fa: true,
      tokenTemporal: await dosFactores.crearReto(user.id),
      expiraEnSegundos: dosFactores.DURACION_RETO_MS / 1000,
    });
  }

  // ── Login exitoso ──────────────────────────────────────────
  await intentos.reiniciarIntentos(user.id);
  const nueva = await sesion.crearSesion(user, ip);
  registrar('LOGIN_OK', null, 'EXITO');
  res.json({
    token: nueva.accessToken,
    refreshToken: nueva.refreshToken,
    user: await sesion.usuarioPublico(user),
  });
}

router.post('/login', loginLimiter, (req, res) => {
  iniciarSesion(req, res).catch((err) => {
    console.error('[auth] Error en login:', err.code || err.name);
    if (!res.headersSent) res.status(500).json({ message: 'Error en el servidor' });
  });
});

// ── Segundo paso del login (token temporal + código) ──────────
router.post('/login/2fa', segundoPasoLimiter, dosFA.verificarLogin);

// ── Gestión del 2FA: solo Super Admin ─────────────────────────
const gestion2fa = [verifyToken, gestion2faLimiter, dosFA.soloSuperAdmin];
router.get('/2fa/estado',      verifyToken, dosFA.soloSuperAdmin, dosFA.estado);
router.post('/2fa/iniciar',    gestion2fa, dosFA.iniciar);
router.post('/2fa/activar',    gestion2fa, dosFA.activar);
router.post('/2fa/desactivar', gestion2fa, dosFA.desactivar);

// ── Refresh token: emite nuevo access token si el refresh es válido ──────────
router.post('/refresh', (req, res) => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    return res.status(400).json({ message: 'Refresh token requerido' });
  }

  db.query(
    `SELECT rt.*, u.rol, u.nombre, u.activo, u.cargo, u.dependencia, u.sesion_version AS version_usuario
     FROM refresh_tokens rt
     JOIN usuarios u ON u.id = rt.usuario_id
     WHERE rt.token = ? AND rt.revoked = 0`,
    [refreshToken],
    (err, rows) => {
      if (err) return res.status(500).json({ message: 'Error en el servidor' });
      if (rows.length === 0) {
        return res.status(401).json({ message: 'Refresh token inválido o revocado' });
      }

      const rt = rows[0];

      if (!rt.activo) {
        return res.status(403).json({ message: 'Usuario desactivado' });
      }

      if (rt.sesion_version !== rt.version_usuario) {
        db.query('UPDATE refresh_tokens SET revoked=1 WHERE id=?', [rt.id], () => {});
        return res.status(401).json({ message: 'La sesión fue cerrada. Inicie sesión nuevamente.' });
      }

      if (new Date() > new Date(rt.expires_at)) {
        db.query('UPDATE refresh_tokens SET revoked=1 WHERE id=?', [rt.id]);
        return res.status(401).json({ message: 'Refresh token expirado. Inicie sesión nuevamente.' });
      }

      // Rotar refresh token: revocar el actual y emitir uno nuevo
      const newRefreshToken = crypto.randomBytes(64).toString('hex');
      const newExpiresAt = new Date(Date.now() + sesion.DURACION_RENOVACION_MS);

      db.query('UPDATE refresh_tokens SET revoked=1 WHERE id=?', [rt.id], (e) => {
        if (e) { console.error('[auth] Error revocando refresh token:', e.code); return res.status(500).json({ message: 'Error en el servidor' }); }

        db.query(
          'INSERT INTO refresh_tokens (usuario_id, token, expires_at, sesion_version) VALUES (?, ?, ?, ?)',
          [rt.usuario_id, newRefreshToken, newExpiresAt, rt.sesion_version],
          (e2) => {
            if (e2) { console.error('[auth] Error guardando nuevo refresh token:', e2.code); return res.status(500).json({ message: 'Error en el servidor' }); }

            const newAccessToken = sesion.firmarAcceso(
              { id: rt.usuario_id, rol: rt.rol, nombre: rt.nombre, cargo: rt.cargo || null, dependencia: rt.dependencia || null, sv: rt.sesion_version },
              '8h'
            );

            res.json({ token: newAccessToken, refreshToken: newRefreshToken });
          }
        );
      });
    }
  );
});

// ── Logout: revocar refresh token ────────────────────────────────────────────
router.post('/logout', (req, res) => {
  const { refreshToken } = req.body;
  if (refreshToken) {
    db.query('UPDATE refresh_tokens SET revoked=1 WHERE token=?', [refreshToken],
      (e) => { if (e) console.error('[auth] Error revocando refresh token en logout:', e); }
    );
  }
  res.json({ message: 'Sesión cerrada' });
});

// ── Forgot password: verify username + email, send reset link by email ────────
const mailer = require('../config/mailer');

router.post('/forgot-password', (req, res) => {
  const { username, email } = req.body;
  if (!username || !email) {
    return res.status(400).json({ message: 'Usuario y correo son requeridos' });
  }

  db.query(
    'SELECT id, nombre, email FROM usuarios WHERE username = ? AND activo = 1',
    [username],
    async (err, results) => {
      if (err) return res.status(500).json({ message: 'Error en el servidor' });
      if (results.length === 0) {
        return res.status(404).json({ message: 'Usuario no encontrado o inactivo' });
      }
      const user = results[0];
      // Compare email case-insensitively
      if (user.email.toLowerCase() !== email.trim().toLowerCase()) {
        return res.status(401).json({ message: 'El correo no coincide con el usuario' });
      }
      // Issue a short-lived reset token scoped to password reset only
      const resetToken = jwt.sign(
        { id: user.id, scope: 'password_reset' },
        process.env.JWT_SECRET,
        { expiresIn: '15m' }
      );
      const resetUrl = `${process.env.FRONTEND_URL}/reset-password?token=${resetToken}`;
      try {
        await mailer.sendPasswordReset(user.email, user.nombre, resetUrl);
        res.json({ message: 'Se ha enviado un enlace de recuperación a tu correo electrónico.' });
      } catch (mailErr) {
        console.error('[forgot-password] Error al enviar correo:', mailErr);
        res.status(500).json({ message: 'No se pudo enviar el correo. Intenta de nuevo más tarde.' });
      }
    }
  );
});

// ── Reset password: validate reset token, hash and save new password ──────────
router.post('/reset-password', async (req, res) => {
  const { resetToken, newPassword } = req.body;
  if (!resetToken || !newPassword) {
    return res.status(400).json({ message: 'Token y nueva contraseña son requeridos' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ message: 'La contraseña debe tener al menos 8 caracteres' });
  }

  let decoded;
  try {
    decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'El enlace de recuperación expiró o es inválido' });
  }

  if (decoded.scope !== 'password_reset') {
    return res.status(401).json({ message: 'Token no válido para este propósito' });
  }

  try {
    const hashed = await bcrypt.hash(newPassword, 10);
    db.query(
      'UPDATE usuarios SET password = ? WHERE id = ?',
      [hashed, decoded.id],
      (err, result) => {
        if (err) return res.status(500).json({ message: 'Error al actualizar contraseña' });
        if (result.affectedRows === 0) {
          return res.status(404).json({ message: 'Usuario no encontrado' });
        }
        res.json({ message: 'Contraseña actualizada exitosamente' });
      }
    );
  } catch {
    res.status(500).json({ message: 'Error al procesar la contraseña' });
  }
});

module.exports = router;
