/**
 * Verificación en dos pasos (TOTP).
 *   - verificarLogin: segundo paso del inicio de sesión.
 *   - estado / iniciar / activar / desactivar: solo Super Admin.
 *
 * Nunca registrar secretos, códigos ni tokens: en los errores se escribe solo
 * el código del error, porque el objeto de MySQL incluye la consulta completa.
 */
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const db = require('../db');
const { logEvent, getClientIP } = require('../middleware/audit');
const intentos = require('../services/intentos.service');
const sesion = require('../services/sesion.service');
const dosFactores = require('../services/dosFactores.service');
const cifrado = require('../utils/cifrado2fa');
const totp = require('../utils/totp');

const EMISOR = 'Control Interno';
const MSG_SIN_CONFIG = 'La verificación en dos pasos no está disponible: falta configurarla en el servidor.';
const MSG_RETO_VENCIDO = 'La verificación expiró. Ingrese su usuario y contraseña nuevamente.';

function auditar(req, user, accion, detalle, resultado = 'EXITO') {
  logEvent({
    usuario_id: user?.id ?? null,
    usuario_nombre: user?.nombre ?? null,
    accion,
    modulo: 'auth',
    detalle,
    ip: getClientIP(req),
    metodo: req.method,
    ruta: req.originalUrl,
    resultado,
  });
}

/** Envuelve un controlador async y evita filtrar datos en los registros. */
const seguro = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    console.error('[2fa] Error:', err.code || err.name);
    if (!res.headersSent) res.status(500).json({ message: 'Error en el servidor' });
  }
};

/** Comprueba que haya clave y que el secreto guardado se pueda descifrar. */
function secretoLegible(secretoCifrado, usuarioId) {
  try {
    cifrado.descifrarSecreto(secretoCifrado, usuarioId);
    return true;
  } catch (err) {
    console.error('[2fa] No se pudo descifrar el secreto; revise TOTP_ENC_KEY:', err.code || err.name);
    return false;
  }
}

function responderBloqueado(res, minRestantes) {
  return res.status(423).json({
    message: intentos.mensajeBloqueado(minRestantes),
    bloqueado: true,
    minRestantes,
  });
}

/**
 * Respuesta para una contraseña o un código incorrecto.
 * En las rutas con sesión se usa 400: un 401 haría que el frontend intentara
 * renovar la sesión y repitiera la petición.
 */
async function responderFallo(req, res, user, numero, { estadoHttp, mensaje }) {
  const { bloqueado, restantes } = await intentos.registrarFallo(user.id, numero);
  if (bloqueado) {
    auditar(req, user, 'LOGIN_BLOQUEADO', `Cuenta bloqueada tras ${intentos.MAX_INTENTOS} intentos fallidos`, 'FALLO');
    return res.status(423).json({
      message: intentos.mensajeRecienBloqueado(),
      bloqueado: true,
      minRestantes: intentos.BLOQUEO_MIN,
    });
  }
  return res.status(estadoHttp).json({ message: `${mensaje} ${intentos.mensajeRestantes(restantes)}` });
}

// ── Segundo paso del login ─────────────────────────────────────
exports.verificarLogin = seguro(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { tokenTemporal, codigo } = req.body || {};
  if (typeof tokenTemporal !== 'string' || typeof codigo !== 'string' || !tokenTemporal || !codigo.trim()) {
    return res.status(400).json({ message: 'El código es requerido' });
  }

  const user = await dosFactores.buscarReto(tokenTemporal);
  if (!user) return res.status(401).json({ message: MSG_RETO_VENCIDO, reiniciar: true });

  if (Number(user.reto_expira_ms) <= Date.now()) {
    await dosFactores.consumirReto(user.id, user.reto_hash);
    auditar(req, user, 'LOGIN_FAIL', 'Verificación en dos pasos expirada', 'FALLO');
    return res.status(401).json({ message: MSG_RETO_VENCIDO, reiniciar: true });
  }
  if (!user.activo) return res.status(403).json({ message: 'Usuario desactivado', reiniciar: true });
  if (!secretoLegible(user.secreto_cifrado, user.id)) {
    return res.status(503).json({ message: MSG_SIN_CONFIG });
  }

  const intento = await intentos.reservarIntento(user.id);
  if (!intento.permitido) {
    auditar(req, user, 'LOGIN_BLOQUEADO', 'Cuenta bloqueada: segundo paso rechazado', 'FALLO');
    return responderBloqueado(res, intento.minRestantes);
  }

  const tipo = await dosFactores.consumirCodigo(user.id, user.secreto_cifrado, codigo);
  if (!tipo) {
    auditar(req, user, '2FA_CODIGO_INCORRECTO',
      `Código incorrecto o ya usado en el inicio de sesión (intento ${intento.numero}/${intentos.MAX_INTENTOS})`, 'FALLO');
    return responderFallo(req, res, user, intento.numero, {
      estadoHttp: 401, mensaje: 'Código incorrecto o ya utilizado.',
    });
  }

  if (!(await dosFactores.consumirReto(user.id, user.reto_hash))) {
    await intentos.devolverIntento(user.id);
    return res.status(401).json({ message: MSG_RETO_VENCIDO, reiniciar: true });
  }

  await intentos.reiniciarIntentos(user.id);
  const nueva = await sesion.crearSesion(user, getClientIP(req));
  auditar(req, user, 'LOGIN_OK',
    tipo === 'app' ? 'Ingreso con 2FA (código de la aplicación)' : 'Ingreso con 2FA (código de respaldo)');

  res.json({
    token: nueva.accessToken,
    refreshToken: nueva.refreshToken,
    user: await sesion.usuarioPublico(user),
    ...(tipo === 'respaldo' && { codigosRestantes: await dosFactores.codigosDisponibles(user.id) }),
  });
});

// ── Gestión (solo Super Admin) ─────────────────────────────────

/** Valida el rol contra la base de datos, no solo contra el token. */
exports.soloSuperAdmin = async (req, res, next) => {
  try {
    const [filas] = await db.promise().query('SELECT * FROM usuarios WHERE id=?', [req.user.id]);
    const user = filas[0];
    if (!user || !user.activo || user.rol !== 'SUPER_ADMIN') {
      auditar(req, user || req.user, 'ACCESO_DENEGADO', 'Intento de usar el 2FA sin ser Super Admin', 'BLOQUEADO');
      return res.status(403).json({ message: 'Solo el Super Administrador puede gestionar la verificación en dos pasos.' });
    }
    req.cuenta = user;
    res.set('Cache-Control', 'no-store');
    next();
  } catch (err) {
    console.error('[2fa] Error validando el rol:', err.code || err.name);
    res.status(500).json({ message: 'Error en el servidor' });
  }
};

exports.estado = seguro(async (req, res) => {
  const fila = await dosFactores.obtenerEstado(req.cuenta.id);
  const activo = !!fila?.activo;
  res.json({
    activo,
    activadoEn: activo ? fila.activado_en : null,
    codigosRestantes: activo ? await dosFactores.codigosDisponibles(req.cuenta.id) : 0,
    disponible: cifrado.claveConfigurada(),
  });
});

/** Paso 1: confirma la contraseña y genera un secreto todavía inactivo. */
exports.iniciar = seguro(async (req, res) => {
  const user = req.cuenta;
  const { password } = req.body || {};
  if (typeof password !== 'string' || !password) {
    return res.status(400).json({ message: 'La contraseña es requerida' });
  }
  if (!cifrado.claveConfigurada()) return res.status(503).json({ message: MSG_SIN_CONFIG });

  const actual = await dosFactores.obtenerEstado(user.id);
  if (actual?.activo) return res.status(409).json({ message: 'La verificación en dos pasos ya está activa.' });

  const intento = await intentos.reservarIntento(user.id);
  if (!intento.permitido) return responderBloqueado(res, intento.minRestantes);

  if (!(await bcrypt.compare(password, user.password))) {
    auditar(req, user, '2FA_PASSWORD_INCORRECTA', 'Contraseña incorrecta al iniciar la activación', 'FALLO');
    return responderFallo(req, res, user, intento.numero, { estadoHttp: 400, mensaje: 'Contraseña incorrecta.' });
  }
  await intentos.devolverIntento(user.id);

  const secreto = totp.generarSecreto();
  await db.promise().query('INSERT IGNORE INTO usuario_2fa (usuario_id) VALUES (?)', [user.id]);
  const [r] = await db.promise().query(
    'UPDATE usuario_2fa SET secreto_cifrado=?, ultimo_contador=0 WHERE usuario_id=? AND activo=0',
    [cifrado.cifrarSecreto(secreto, user.id), user.id]
  );
  if (r.affectedRows !== 1) {
    return res.status(409).json({ message: 'La verificación en dos pasos ya está activa.' });
  }

  const uri = totp.uriOtpauth(secreto, user.username, EMISOR);
  res.json({ secreto, uri, qr: await QRCode.toDataURL(uri, { margin: 2, width: 240 }) });
});

/** Paso 2: activa solo si el código de la aplicación es correcto. */
exports.activar = seguro(async (req, res) => {
  const user = req.cuenta;
  const codigo = cifrado.normalizarCodigo(req.body?.codigo);
  if (!/^\d{6}$/.test(codigo)) {
    return res.status(400).json({ message: 'Escriba el código de 6 dígitos de su aplicación.' });
  }

  const fila = await dosFactores.obtenerEstado(user.id);
  if (fila?.activo) return res.status(409).json({ message: 'La verificación en dos pasos ya está activa.' });
  if (!fila?.secreto_cifrado) {
    return res.status(400).json({ message: 'Primero confirme su contraseña para generar el código QR.' });
  }
  if (!secretoLegible(fila.secreto_cifrado, user.id)) {
    return res.status(503).json({ message: MSG_SIN_CONFIG });
  }

  const contador = totp.buscarContador(cifrado.descifrarSecreto(fila.secreto_cifrado, user.id), codigo);
  if (contador === null) {
    auditar(req, user, '2FA_CODIGO_INCORRECTO', 'Código incorrecto durante la activación', 'FALLO');
    return res.status(400).json({ message: 'Código incorrecto. Revise la hora de su teléfono e intente con el código actual.' });
  }

  const codigos = cifrado.generarCodigosRespaldo();
  const ip = getClientIP(req);

  const nueva = await dosFactores.enTransaccion(async (conn) => {
    const [r] = await conn.query(
      `UPDATE usuario_2fa SET activo=1, ultimo_contador=?, activado_en=NOW()
        WHERE usuario_id=? AND activo=0 AND secreto_cifrado=?`,
      [contador, user.id, fila.secreto_cifrado]
    );
    if (r.affectedRows !== 1) return null;

    await conn.query('DELETE FROM usuario_2fa_respaldo WHERE usuario_id=?', [user.id]);
    await conn.query(
      'INSERT INTO usuario_2fa_respaldo (usuario_id, codigo_hash) VALUES ?',
      [codigos.map((c) => [user.id, cifrado.hashRespaldo(c, user.id)])]
    );

    // Cierra las demás sesiones y entrega una nueva a la actual.
    await conn.query('UPDATE usuarios SET sesion_version = sesion_version + 1 WHERE id=?', [user.id]);
    const [filas] = await conn.query('SELECT * FROM usuarios WHERE id=?', [user.id]);
    return sesion.crearSesion(filas[0], ip, conn);
  });

  if (!nueva) return res.status(409).json({ message: 'La activación cambió. Genere el código QR nuevamente.' });

  req.app.get('cerrarSockets')?.(user.id);
  auditar(req, user, '2FA_ACTIVADO', 'Verificación en dos pasos activada; se cerraron las demás sesiones');

  res.json({ codigosRespaldo: codigos, token: nueva.accessToken, refreshToken: nueva.refreshToken });
});

/** Exige la contraseña y un código vigente o de respaldo. */
exports.desactivar = seguro(async (req, res) => {
  const user = req.cuenta;
  const { password, codigo } = req.body || {};
  if (typeof password !== 'string' || typeof codigo !== 'string' || !password || !codigo.trim()) {
    return res.status(400).json({ message: 'La contraseña y el código son requeridos' });
  }

  const fila = await dosFactores.obtenerEstado(user.id);
  if (!fila?.activo) return res.status(409).json({ message: 'La verificación en dos pasos no está activa.' });
  if (!secretoLegible(fila.secreto_cifrado, user.id)) {
    return res.status(503).json({ message: MSG_SIN_CONFIG });
  }

  const intento = await intentos.reservarIntento(user.id);
  if (!intento.permitido) return responderBloqueado(res, intento.minRestantes);

  const rechazo = { estadoHttp: 400, mensaje: 'La contraseña o el código no son correctos.' };
  if (!(await bcrypt.compare(password, user.password))) {
    auditar(req, user, '2FA_PASSWORD_INCORRECTA', 'Contraseña incorrecta al desactivar', 'FALLO');
    return responderFallo(req, res, user, intento.numero, rechazo);
  }
  if (!(await dosFactores.consumirCodigo(user.id, fila.secreto_cifrado, codigo))) {
    auditar(req, user, '2FA_CODIGO_INCORRECTO', 'Código incorrecto o ya usado al desactivar', 'FALLO');
    return responderFallo(req, res, user, intento.numero, rechazo);
  }

  await dosFactores.enTransaccion((conn) => dosFactores.borrarDatos(conn, user.id));
  await intentos.reiniciarIntentos(user.id);
  auditar(req, user, '2FA_DESACTIVADO', 'Verificación en dos pasos desactivada');
  res.json({ message: 'Verificación en dos pasos desactivada.' });
});
