/**
 * Operaciones del 2FA sobre la base de datos.
 *
 * Cada código se consume con un UPDATE condicional, de modo que solo una de
 * varias peticiones simultáneas puede usarlo.
 */
const crypto = require('crypto');
const db = require('../db');
const totp = require('../utils/totp');
const cifrado = require('../utils/cifrado2fa');

const DURACION_RETO_MS = 5 * 60 * 1000;

const query = (sql, params) => db.promise().query(sql, params).then(([r]) => r);
const sha256 = (texto) => crypto.createHash('sha256').update(texto).digest('hex');

async function obtenerEstado(usuarioId) {
  const filas = await query('SELECT * FROM usuario_2fa WHERE usuario_id=?', [usuarioId]);
  return filas[0] || null;
}

async function codigosDisponibles(usuarioId) {
  const filas = await query(
    'SELECT COUNT(*) AS total FROM usuario_2fa_respaldo WHERE usuario_id=? AND usado_en IS NULL',
    [usuarioId]
  );
  return Number(filas[0].total);
}

/** Ejecuta `fn` dentro de una transacción. */
async function enTransaccion(fn) {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const resultado = await fn(conn);
    await conn.commit();
    return resultado;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

// ── Reto temporal entre el primer y el segundo paso del login ──
// Es un valor aleatorio (no un JWT): no sirve para acceder a la API.

async function crearReto(usuarioId) {
  const token = crypto.randomBytes(32).toString('hex');
  await query(
    'UPDATE usuario_2fa SET reto_hash=?, reto_expira_ms=? WHERE usuario_id=? AND activo=1',
    [sha256(token), Date.now() + DURACION_RETO_MS, usuarioId]
  );
  return token;
}

async function buscarReto(token) {
  const filas = await query(
    `SELECT u.*, f.secreto_cifrado, f.reto_hash, f.reto_expira_ms
       FROM usuario_2fa f JOIN usuarios u ON u.id = f.usuario_id
      WHERE f.reto_hash=? AND f.activo=1`,
    [sha256(token)]
  );
  return filas[0] || null;
}

/** Invalida el reto. Devuelve true solo para quien logre consumirlo. */
async function consumirReto(usuarioId, retoHash) {
  const r = await query(
    'UPDATE usuario_2fa SET reto_hash=NULL, reto_expira_ms=NULL WHERE usuario_id=? AND reto_hash=?',
    [usuarioId, retoHash]
  );
  return r.affectedRows === 1;
}

// ── Verificación de códigos ────────────────────────────────────

async function consumirCodigoApp(usuarioId, secretoCifrado, codigo) {
  const secreto = cifrado.descifrarSecreto(secretoCifrado, usuarioId);
  const contador = totp.buscarContador(secreto, codigo);
  if (contador === null) return false;
  // Solo se acepta un intervalo posterior al último usado.
  const r = await query(
    'UPDATE usuario_2fa SET ultimo_contador=? WHERE usuario_id=? AND activo=1 AND ultimo_contador < ?',
    [contador, usuarioId, contador]
  );
  return r.affectedRows === 1;
}

async function consumirCodigoRespaldo(usuarioId, codigo) {
  const recibido = Buffer.from(cifrado.hashRespaldo(codigo, usuarioId), 'hex');
  const filas = await query(
    'SELECT id, codigo_hash FROM usuario_2fa_respaldo WHERE usuario_id=? AND usado_en IS NULL',
    [usuarioId]
  );
  let encontrado = null;
  for (const fila of filas) {
    if (crypto.timingSafeEqual(Buffer.from(fila.codigo_hash, 'hex'), recibido)) encontrado = fila.id;
  }
  if (encontrado === null) return false;
  const r = await query(
    'UPDATE usuario_2fa_respaldo SET usado_en=NOW() WHERE id=? AND usado_en IS NULL',
    [encontrado]
  );
  return r.affectedRows === 1;
}

/**
 * Comprueba y consume un código de la aplicación o de respaldo.
 * Devuelve 'app', 'respaldo' o null si no es válido o ya se usó.
 */
async function consumirCodigo(usuarioId, secretoCifrado, codigo) {
  const limpio = cifrado.normalizarCodigo(codigo);
  if (/^\d{6}$/.test(limpio)) {
    return (await consumirCodigoApp(usuarioId, secretoCifrado, limpio)) ? 'app' : null;
  }
  if (cifrado.esCodigoRespaldo(limpio)) {
    return (await consumirCodigoRespaldo(usuarioId, limpio)) ? 'respaldo' : null;
  }
  return null;
}

/** Borra el secreto y los códigos de respaldo. */
async function borrarDatos(conn, usuarioId) {
  await conn.query('DELETE FROM usuario_2fa_respaldo WHERE usuario_id=?', [usuarioId]);
  await conn.query('DELETE FROM usuario_2fa WHERE usuario_id=?', [usuarioId]);
}

module.exports = {
  DURACION_RETO_MS,
  obtenerEstado,
  codigosDisponibles,
  enTransaccion,
  crearReto,
  buscarReto,
  consumirReto,
  consumirCodigo,
  borrarDatos,
};
