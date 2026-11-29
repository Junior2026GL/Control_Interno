const test = require('node:test');
const assert = require('node:assert/strict');
const totp = require('../utils/totp');
const cifrado = require('../utils/cifrado2fa');

// Secreto de los vectores de prueba de la RFC 6238 (SHA-1).
const SECRETO_RFC = totp.base32Encode(Buffer.from('12345678901234567890'));

test('TOTP: vectores de la RFC 6238 (8 y 6 dígitos)', () => {
  const vectores = [
    [59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'],
    [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130'],
  ];
  for (const [segundos, esperado] of vectores) {
    const contador = totp.contadorActual(segundos * 1000);
    assert.equal(totp.hotp(SECRETO_RFC, contador, 8), esperado);
    assert.equal(totp.hotp(SECRETO_RFC, contador), esperado.slice(-6));
  }
});

test('TOTP: acepta un intervalo antes y después, no más', () => {
  const ahora = 1_800_000_000_000;
  const c = totp.contadorActual(ahora);
  for (const d of [-1, 0, 1]) {
    assert.equal(totp.buscarContador(SECRETO_RFC, totp.hotp(SECRETO_RFC, c + d), ahora), c + d);
  }
  for (const d of [-2, 2]) {
    assert.equal(totp.buscarContador(SECRETO_RFC, totp.hotp(SECRETO_RFC, c + d), ahora), null);
  }
  for (const malo of ['', '12345', '1234567', 'abcdef']) {
    assert.equal(totp.buscarContador(SECRETO_RFC, malo, ahora), null);
  }
});

test('Base32 ida y vuelta, y URI para la aplicación', () => {
  const secreto = totp.generarSecreto();
  assert.match(secreto, /^[A-Z2-7]{32}$/);
  assert.equal(totp.base32Encode(totp.base32Decode(secreto)), secreto);
  const uri = totp.uriOtpauth(secreto, 'usuario', 'Control Interno');
  assert.match(uri, /^otpauth:\/\/totp\/Control%20Interno:usuario\?/);
  assert.match(uri, /algorithm=SHA1&digits=6&period=30/);
});

test('Cifrado AES-256-GCM del secreto', () => {
  process.env.TOTP_ENC_KEY = 'k'.repeat(32);
  const secreto = totp.generarSecreto();
  const a = cifrado.cifrarSecreto(secreto, 1);
  assert.notEqual(a, cifrado.cifrarSecreto(secreto, 1), 'cada cifrado usa un IV distinto');
  assert.ok(!a.includes(secreto));
  assert.equal(cifrado.descifrarSecreto(a, 1), secreto);
  assert.throws(() => cifrado.descifrarSecreto(a, 2), 'no sirve para otro usuario');

  const partes = a.split(':');
  const datos = Buffer.from(partes[3], 'base64');
  datos[0] ^= 1;
  partes[3] = datos.toString('base64');
  assert.throws(() => cifrado.descifrarSecreto(partes.join(':'), 1), 'detecta alteraciones');

  process.env.TOTP_ENC_KEY = 'z'.repeat(32);
  assert.throws(() => cifrado.descifrarSecreto(a, 1), 'otra clave no descifra');
  process.env.TOTP_ENC_KEY = 'corta';
  assert.equal(cifrado.claveConfigurada(), false);
  assert.throws(() => cifrado.cifrarSecreto(secreto, 1), /32 caracteres/);
});

test('Códigos de respaldo: 8 distintos y hash sin el código', () => {
  process.env.TOTP_ENC_KEY = 'k'.repeat(32);
  const codigos = cifrado.generarCodigosRespaldo();
  assert.equal(new Set(codigos).size, 8);
  for (const c of codigos) assert.match(c, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  const hash = cifrado.hashRespaldo(codigos[0], 1);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(cifrado.hashRespaldo(codigos[0].toLowerCase().replace('-', ' '), 1), hash);
  assert.notEqual(cifrado.hashRespaldo(codigos[0], 2), hash);
});
