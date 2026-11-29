/**
 * TOTP (RFC 6238) con SHA-1, 6 dígitos e intervalos de 30 segundos.
 * Compatible con Google Authenticator, Microsoft Authenticator y Authy.
 */
const crypto = require('crypto');

const ALFABETO_B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const PERIODO_SEG  = 30;
const DIGITOS      = 6;
const TOLERANCIA   = 1; // intervalos antes y después

function base32Encode(buffer) {
  let bits = 0;
  let valor = 0;
  let salida = '';
  for (const byte of buffer) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO_B32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
    valor &= (1 << bits) - 1;
  }
  if (bits > 0) salida += ALFABETO_B32[(valor << (5 - bits)) & 31];
  return salida;
}

function base32Decode(texto) {
  const limpio = String(texto).toUpperCase().replace(/[\s=]/g, '');
  let bits = 0;
  let valor = 0;
  const bytes = [];
  for (const caracter of limpio) {
    const indice = ALFABETO_B32.indexOf(caracter);
    if (indice === -1) throw new Error('Base32 inválido');
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
    valor &= (1 << bits) - 1;
  }
  return Buffer.from(bytes);
}

/** Secreto de 160 bits, el tamaño recomendado para HMAC-SHA1. */
function generarSecreto() {
  return base32Encode(crypto.randomBytes(20));
}

/** HOTP (RFC 4226). */
function hotp(secretoBase32, contador, digitos = DIGITOS) {
  const mensaje = Buffer.alloc(8);
  mensaje.writeBigUInt64BE(BigInt(contador));
  const hmac = crypto.createHmac('sha1', base32Decode(secretoBase32)).update(mensaje).digest();
  const desplazamiento = hmac[hmac.length - 1] & 0x0f;
  const numero = hmac.readUInt32BE(desplazamiento) & 0x7fffffff;
  return String(numero % 10 ** digitos).padStart(digitos, '0');
}

function contadorActual(ahoraMs = Date.now()) {
  return Math.floor(ahoraMs / 1000 / PERIODO_SEG);
}

/**
 * Devuelve el intervalo (contador) al que corresponde el código, o null.
 * Evalúa siempre los tres intervalos y compara en tiempo constante.
 */
function buscarContador(secretoBase32, codigo, ahoraMs = Date.now()) {
  if (!/^\d{6}$/.test(String(codigo))) return null;
  const recibido = Buffer.from(String(codigo));
  const actual = contadorActual(ahoraMs);
  let encontrado = null;
  for (let d = -TOLERANCIA; d <= TOLERANCIA; d++) {
    const esperado = Buffer.from(hotp(secretoBase32, actual + d));
    if (crypto.timingSafeEqual(esperado, recibido)) encontrado = actual + d;
  }
  return encontrado;
}

/** URI que las aplicaciones de autenticación leen desde el código QR. */
function uriOtpauth(secretoBase32, cuenta, emisor) {
  const etiqueta = `${encodeURIComponent(emisor)}:${encodeURIComponent(cuenta)}`;
  return `otpauth://totp/${etiqueta}?secret=${secretoBase32}`
    + `&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=${DIGITOS}&period=${PERIODO_SEG}`;
}

module.exports = {
  base32Encode,
  base32Decode,
  generarSecreto,
  hotp,
  contadorActual,
  buscarContador,
  uriOtpauth,
};
