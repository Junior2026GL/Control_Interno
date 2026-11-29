/**
 * Protección de los datos del 2FA con una clave propia (TOTP_ENC_KEY).
 *   - Secretos TOTP: AES-256-GCM, ligados al id del usuario.
 *   - Códigos de respaldo: solo se guarda su HMAC-SHA256.
 */
const crypto = require('crypto');

const MIN_CLAVE = 32;
// Sin 0/O ni 1/I para evitar confusiones al copiarlos a mano.
const ALFABETO_RESPALDO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LARGO_RESPALDO = 10;
const CANTIDAD_RESPALDO = 8;

function claveConfigurada() {
  return (process.env.TOTP_ENC_KEY || '').length >= MIN_CLAVE;
}

function derivarClave(uso) {
  if (!claveConfigurada()) {
    const error = new Error(`TOTP_ENC_KEY no está definida o tiene menos de ${MIN_CLAVE} caracteres`);
    error.code = 'TOTP_SIN_CLAVE';
    throw error;
  }
  return crypto.createHmac('sha256', process.env.TOTP_ENC_KEY).update(uso).digest();
}

function cifrarSecreto(secreto, usuarioId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derivarClave('secreto-totp'), iv);
  cipher.setAAD(Buffer.from(`usuario:${usuarioId}`));
  const datos = Buffer.concat([cipher.update(secreto, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), datos]
    .map((p) => (Buffer.isBuffer(p) ? p.toString('base64') : p))
    .join(':');
}

function descifrarSecreto(cifrado, usuarioId) {
  const [version, iv, etiqueta, datos] = String(cifrado).split(':');
  if (version !== 'v1' || !datos) throw new Error('Formato de secreto desconocido');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm', derivarClave('secreto-totp'), Buffer.from(iv, 'base64'), { authTagLength: 16 }
  );
  decipher.setAAD(Buffer.from(`usuario:${usuarioId}`));
  decipher.setAuthTag(Buffer.from(etiqueta, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(datos, 'base64')), decipher.final()]).toString('utf8');
}

/** Quita espacios y guiones; los códigos de respaldo no distinguen mayúsculas. */
function normalizarCodigo(codigo) {
  return String(codigo || '').replace(/[\s-]/g, '').toUpperCase();
}

function esCodigoRespaldo(normalizado) {
  return normalizado.length === LARGO_RESPALDO
    && [...normalizado].every((c) => ALFABETO_RESPALDO.includes(c));
}

function generarCodigosRespaldo() {
  const codigos = new Set();
  while (codigos.size < CANTIDAD_RESPALDO) {
    let codigo = '';
    for (let i = 0; i < LARGO_RESPALDO; i++) {
      codigo += ALFABETO_RESPALDO[crypto.randomInt(ALFABETO_RESPALDO.length)];
    }
    codigos.add(`${codigo.slice(0, 5)}-${codigo.slice(5)}`);
  }
  return [...codigos];
}

function hashRespaldo(codigo, usuarioId) {
  return crypto
    .createHmac('sha256', derivarClave('codigo-respaldo'))
    .update(`${usuarioId}:${normalizarCodigo(codigo)}`)
    .digest('hex');
}

module.exports = {
  claveConfigurada,
  cifrarSecreto,
  descifrarSecreto,
  normalizarCodigo,
  esCodigoRespaldo,
  generarCodigosRespaldo,
  hashRespaldo,
};
