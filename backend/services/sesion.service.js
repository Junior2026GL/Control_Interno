/**
 * Sesiones: token de acceso (JWT) y token de renovación (guardado en la BD).
 *
 * usuarios.sesion_version permite cerrar sesiones al instante: al aumentarlo,
 * los tokens emitidos antes dejan de ser válidos.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../db');

const DURACION_RENOVACION_MS = 12 * 60 * 60 * 1000;

function firmarAcceso(datos, expiresIn) {
  return jwt.sign(datos, process.env.JWT_SECRET, { expiresIn });
}

/**
 * Revoca las sesiones anteriores del usuario y crea una nueva.
 * `ejecutor` permite usar la conexión de una transacción.
 */
async function crearSesion(user, ip, ejecutor = db.promise()) {
  const version = user.sesion_version || 0;
  const accessToken = firmarAcceso(
    { id: user.id, rol: user.rol, nombre: user.nombre, sv: version },
    '15m'
  );
  const refreshToken = crypto.randomBytes(64).toString('hex');
  const expira = new Date(Date.now() + DURACION_RENOVACION_MS);

  await ejecutor.query('UPDATE refresh_tokens SET revoked=1 WHERE usuario_id=? AND revoked=0', [user.id]);

  try {
    await ejecutor.query(
      'INSERT INTO refresh_tokens (usuario_id, token, expires_at, ip, sesion_version) VALUES (?, ?, ?, ?, ?)',
      [user.id, refreshToken, expira, ip, version]
    );
  } catch (err) {
    // Compatibilidad con esquemas antiguos sin columna ip.
    if (err.code !== 'ER_BAD_FIELD_ERROR') throw err;
    await ejecutor.query(
      'INSERT INTO refresh_tokens (usuario_id, token, expires_at, sesion_version) VALUES (?, ?, ?, ?)',
      [user.id, refreshToken, expira, version]
    );
  }

  return { accessToken, refreshToken };
}

/** Datos que el frontend recibe al iniciar sesión. */
async function usuarioPublico(user) {
  let modulos = [];
  try {
    const [filas] = await db.promise().query(
      'SELECT m.clave FROM modulos m JOIN usuario_modulos um ON m.id = um.modulo_id WHERE um.usuario_id = ?',
      [user.id]
    );
    modulos = filas.map((r) => r.clave);
  } catch (err) {
    console.error('[auth] Error leyendo módulos:', err.code || err.name);
  }
  return { id: user.id, nombre: user.nombre, rol: user.rol, modulos };
}

/**
 * Valida un token de acceso. Rechaza los tokens de otro propósito (por ejemplo,
 * el de recuperación de contraseña) y las sesiones cerradas.
 * Lanza un error con code 'SESION_INVALIDA' o el error de la base de datos.
 */
async function validarTokenAcceso(token) {
  const invalido = (motivo) => Object.assign(new Error(motivo), { code: 'SESION_INVALIDA' });

  let datos;
  try {
    datos = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    throw invalido(err.message);
  }
  if (datos.scope || !datos.id || !datos.rol) throw invalido('El token no es de sesión');

  const [filas] = await db.promise().query('SELECT sesion_version FROM usuarios WHERE id=?', [datos.id]);
  if (!filas.length || (datos.sv || 0) !== filas[0].sesion_version) throw invalido('Sesión cerrada');
  return datos;
}

module.exports = {
  DURACION_RENOVACION_MS,
  firmarAcceso,
  crearSesion,
  usuarioPublico,
  validarTokenAcceso,
};
