/**
 * Contador de intentos fallidos y bloqueo de cuentas.
 *
 * Antes de comprobar una contraseña o un código se "reserva" un intento con un
 * UPDATE condicional. Así, varias peticiones simultáneas no pueden probar más
 * de MAX_INTENTOS veces. Según el resultado se registra el fallo, se devuelve
 * el intento o se reinicia el contador.
 */
const db = require('../db');

const MAX_INTENTOS = 3;
const BLOQUEO_MIN  = 15;

const query = (sql, params) => db.promise().query(sql, params).then(([r]) => r);
const finBloqueo = () => new Date(Date.now() + BLOQUEO_MIN * 60 * 1000);

async function reservarIntento(usuarioId) {
  // Un bloqueo vencido reinicia el contador.
  await query(
    `UPDATE usuarios SET login_intentos=0, login_bloqueado_hasta=NULL
      WHERE id=? AND login_bloqueado_hasta IS NOT NULL AND login_bloqueado_hasta <= ?`,
    [usuarioId, new Date()]
  );

  // LAST_INSERT_ID(expr) devuelve el número de intento de forma atómica.
  const reserva = await query(
    `UPDATE usuarios SET login_intentos = LAST_INSERT_ID(COALESCE(login_intentos,0) + 1)
      WHERE id=? AND login_bloqueado_hasta IS NULL AND COALESCE(login_intentos,0) < ?`,
    [usuarioId, MAX_INTENTOS]
  );
  if (reserva.affectedRows === 1) return { permitido: true, numero: reserva.insertId };

  // Intentos agotados sin fecha de bloqueo: se fija ahora.
  await query(
    `UPDATE usuarios SET login_bloqueado_hasta=?
      WHERE id=? AND login_bloqueado_hasta IS NULL AND login_intentos >= ?`,
    [finBloqueo(), usuarioId, MAX_INTENTOS]
  );
  const filas = await query('SELECT login_bloqueado_hasta FROM usuarios WHERE id=?', [usuarioId]);
  const hasta = filas[0]?.login_bloqueado_hasta;
  const minRestantes = hasta
    ? Math.max(1, Math.ceil((new Date(hasta) - Date.now()) / 60000))
    : BLOQUEO_MIN;
  return { permitido: false, minRestantes };
}

/** El intento reservado resultó incorrecto. Bloquea la cuenta si era el último. */
async function registrarFallo(usuarioId, numero) {
  if (numero >= MAX_INTENTOS) {
    await query(
      'UPDATE usuarios SET login_intentos=?, login_bloqueado_hasta=? WHERE id=?',
      [MAX_INTENTOS, finBloqueo(), usuarioId]
    );
    return { bloqueado: true, restantes: 0 };
  }
  return { bloqueado: false, restantes: MAX_INTENTOS - numero };
}

/** El intento no falló, pero tampoco basta para reiniciar el contador. */
function devolverIntento(usuarioId) {
  return query(
    'UPDATE usuarios SET login_intentos = login_intentos - 1 WHERE id=? AND login_intentos > 0',
    [usuarioId]
  );
}

/** Autenticación completa: se borra el contador. */
function reiniciarIntentos(usuarioId) {
  return query('UPDATE usuarios SET login_intentos=0, login_bloqueado_hasta=NULL WHERE id=?', [usuarioId]);
}

const mensajeBloqueado = (min) =>
  `Cuenta bloqueada por demasiados intentos fallidos. Intente en ${min} minuto${min !== 1 ? 's' : ''}.`;
const mensajeRecienBloqueado = () =>
  `Cuenta bloqueada por ${BLOQUEO_MIN} minutos tras ${MAX_INTENTOS} intentos fallidos.`;
const mensajeRestantes = (n) =>
  (n === 1 ? 'Te queda 1 intento antes de bloquear la cuenta.' : `Te quedan ${n} intentos.`);

module.exports = {
  MAX_INTENTOS,
  BLOQUEO_MIN,
  reservarIntento,
  registrarFallo,
  devolverIntento,
  reiniciarIntentos,
  mensajeBloqueado,
  mensajeRecienBloqueado,
  mensajeRestantes,
};
