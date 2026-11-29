const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { preparar } = require('./entorno');
const totp = require('../utils/totp');

const CLAVE = 'ClaveDePrueba1';
let ctx;
let consecutivo = 0;

// Se guarda todo lo que la API escribe en la consola.
const registros = [];
const sensibles = new Set();
const originales = {};

test.before(async () => {
  for (const nivel of ['log', 'error', 'warn', 'info']) {
    originales[nivel] = console[nivel];
    console[nivel] = (...args) => { registros.push(require('util').format(...args)); };
  }
  ctx = await preparar();
});

test.after(async () => {
  Object.assign(console, originales);
  await ctx?.cerrar();
});

// ── Utilidades ─────────────────────────────────────────────────
async function crearUsuario(rol = 'SUPER_ADMIN') {
  const n = ++consecutivo;
  const username = `prueba${n}`;
  const [r] = await ctx.db.query(
    'INSERT INTO usuarios (nombre, username, email, password, rol) VALUES (?, ?, ?, ?, ?)',
    [`Usuario ${n}`, username, `${username}@ejemplo.test`, await bcrypt.hash(CLAVE, 4), rol]
  );
  return { id: r.insertId, username, rol, ip: `10.${Math.floor(n / 250)}.${n % 250}.1` };
}

async function llamar(metodo, ruta, { body, token, ip, crudo } = {}) {
  const res = await fetch(ctx.url + ruta, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(ip && { 'X-Forwarded-For': ip }),
    },
    body: crudo ?? (body && JSON.stringify(body)),
  });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
}

const login = (u, password = CLAVE) =>
  llamar('POST', '/auth/login', { ip: u.ip, body: { username: u.username, password } });
const paso2 = (u, tokenTemporal, codigo) =>
  llamar('POST', '/auth/login/2fa', { ip: u.ip, body: { tokenTemporal, codigo } });
const gestion = (u, token, accion, body) =>
  llamar(accion === 'estado' ? 'GET' : 'POST', `/auth/2fa/${accion}`, { token, ip: u.ip, body });
const perfil = (token) => llamar('GET', '/users/me', { token });

const codigo = (secreto, desfase = 0) => totp.hotp(secreto, totp.contadorActual() + desfase);

function codigoMalo(secreto) {
  const validos = new Set([-2, -1, 0, 1, 2].map((d) => codigo(secreto, d)));
  let n = 0;
  while (validos.has(String(n).padStart(6, '0'))) n++;
  return String(n).padStart(6, '0');
}

/** Simula que pasó el tiempo: permite volver a usar el intervalo actual. */
const liberarContador = (u) =>
  ctx.db.query('UPDATE usuario_2fa SET ultimo_contador=0 WHERE usuario_id=?', [u.id]);

const fila = async (sql, params) => (await ctx.db.query(sql, params))[0][0];
const cuenta = (u) => fila('SELECT * FROM usuarios WHERE id=?', [u.id]);

/** La auditoría se escribe sin esperar la respuesta: se reintenta un momento. */
async function auditoria(u, accion) {
  for (let i = 0; i < 40; i++) {
    const [filas] = await ctx.db.query('SELECT * FROM auditoria WHERE usuario_id=? AND accion=?', [u.id, accion]);
    if (filas.length) return filas;
    await new Promise((r) => setTimeout(r, 50));
  }
  return [];
}

/** Super Admin con 2FA ya activado. */
async function conDosPasos() {
  const u = await crearUsuario();
  const { body: s } = await login(u);
  const ini = await gestion(u, s.token, 'iniciar', { password: CLAVE });
  const act = await gestion(u, s.token, 'activar', { codigo: codigo(ini.body.secreto) });
  assert.equal(act.status, 200);
  const datos = { secreto: ini.body.secreto, respaldo: act.body.codigosRespaldo, token: act.body.token };
  [datos.secreto, ...datos.respaldo].forEach((v) => sensibles.add(v));
  return { ...u, ...datos, refreshToken: act.body.refreshToken };
}

// ── Activación ─────────────────────────────────────────────────
test('activación: contraseña, secreto cifrado, código y 8 respaldos', async () => {
  const u = await crearUsuario();
  const { body: s } = await login(u);

  assert.equal((await gestion(u, s.token, 'estado')).body.activo, false);
  assert.equal((await gestion(u, s.token, 'activar', { codigo: '123456' })).status, 400);
  assert.equal((await gestion(u, s.token, 'iniciar', { password: 'Incorrecta1' })).status, 400);
  assert.equal((await auditoria(u, '2FA_PASSWORD_INCORRECTA')).length, 1);

  const ini = await gestion(u, s.token, 'iniciar', { password: CLAVE });
  assert.equal(ini.status, 200);
  assert.equal(ini.headers.get('cache-control'), 'no-store');
  assert.match(ini.body.qr, /^data:image\/png;base64,/);
  const { secreto } = ini.body;
  sensibles.add(secreto);

  let guardado = await fila('SELECT * FROM usuario_2fa WHERE usuario_id=?', [u.id]);
  assert.equal(guardado.activo, 0);
  assert.ok(guardado.secreto_cifrado.startsWith('v1:'));
  assert.ok(!guardado.secreto_cifrado.includes(secreto));
  assert.ok((await login(u)).body.token, 'pendiente de activar: el login no pide código');

  const sesion = (await login(u)).body;
  const mal = await gestion(u, sesion.token, 'activar', { codigo: codigoMalo(secreto) });
  assert.equal(mal.status, 400);
  assert.equal((await fila('SELECT activo FROM usuario_2fa WHERE usuario_id=?', [u.id])).activo, 0);

  const ok = await gestion(u, sesion.token, 'activar', { codigo: codigo(secreto) });
  assert.equal(ok.status, 200);
  assert.equal(new Set(ok.body.codigosRespaldo).size, 8);
  ok.body.codigosRespaldo.forEach((c) => sensibles.add(c));

  guardado = await fila('SELECT * FROM usuario_2fa WHERE usuario_id=?', [u.id]);
  assert.equal(guardado.activo, 1);
  const [hashes] = await ctx.db.query('SELECT codigo_hash FROM usuario_2fa_respaldo WHERE usuario_id=?', [u.id]);
  assert.equal(hashes.length, 8);
  for (const { codigo_hash: h } of hashes) assert.match(h, /^[0-9a-f]{64}$/);

  const estado = await gestion(u, ok.body.token, 'estado');
  assert.deepEqual([estado.body.activo, estado.body.codigosRestantes], [true, 8]);
  assert.equal(estado.body.codigosRespaldo, undefined, 'los códigos no se vuelven a mostrar');
  assert.equal((await gestion(u, ok.body.token, 'iniciar', { password: CLAVE })).status, 409);
  assert.equal((await auditoria(u, '2FA_ACTIVADO')).length, 1);
});

test('activación: cierra las demás sesiones y conserva la actual', async () => {
  const u = await crearUsuario();
  const otra = (await login(u)).body;   // otro dispositivo
  const actual = (await login(u)).body;
  assert.equal((await perfil(otra.token)).status, 200);

  const ini = await gestion(u, actual.token, 'iniciar', { password: CLAVE });
  const act = await gestion(u, actual.token, 'activar', { codigo: codigo(ini.body.secreto) });

  assert.equal((await perfil(otra.token)).status, 401);
  assert.equal((await perfil(actual.token)).status, 401, 'la actual se reemplaza por la nueva');
  assert.equal((await perfil(act.body.token)).status, 200);

  const renovar = (refreshToken) => llamar('POST', '/auth/refresh', { body: { refreshToken } });
  assert.equal((await renovar(otra.refreshToken)).status, 401);
  const renovada = await renovar(act.body.refreshToken);
  assert.equal(renovada.status, 200);
  assert.equal((await perfil(renovada.body.token)).status, 200);
});

test('un token de renovación de una versión anterior no revive la sesión', async () => {
  const u = await crearUsuario();
  const s = (await login(u)).body;
  await ctx.db.query('UPDATE usuarios SET sesion_version = sesion_version + 1 WHERE id=?', [u.id]);
  const r = await llamar('POST', '/auth/refresh', { body: { refreshToken: s.refreshToken } });
  assert.equal(r.status, 401);
});

// ── Inicio de sesión en dos pasos ──────────────────────────────
test('login en dos pasos: no hay sesión hasta enviar el código', async () => {
  const u = await conDosPasos();
  const sesiones = async () =>
    (await fila('SELECT COUNT(*) AS n FROM refresh_tokens WHERE usuario_id=?', [u.id])).n;
  const antes = await sesiones();

  const p1 = await login(u);
  assert.equal(p1.status, 200);
  assert.equal(p1.body.requiere2fa, true);
  assert.equal(p1.body.expiraEnSegundos, 300);
  assert.equal(p1.body.token, undefined);
  assert.equal(p1.body.refreshToken, undefined);
  assert.equal(p1.body.user, undefined);
  assert.equal(await sesiones(), antes);

  const temporal = p1.body.tokenTemporal;
  sensibles.add(temporal);
  assert.equal((await perfil(temporal)).status, 401, 'el token temporal no accede a la API');
  assert.equal((await llamar('POST', '/auth/refresh', { body: { refreshToken: temporal } })).status, 401);

  const p2 = await paso2(u, temporal, codigo(u.secreto, 1));
  assert.equal(p2.status, 200);
  assert.equal(p2.body.user.rol, 'SUPER_ADMIN');
  assert.equal((await perfil(p2.body.token)).status, 200);
  assert.equal((await cuenta(u)).login_intentos, 0);
  assert.ok((await auditoria(u, 'LOGIN_OK')).some((f) => /2FA/.test(f.detalle || '')));

  await liberarContador(u);
  assert.equal((await paso2(u, temporal, codigo(u.secreto))).status, 401, 'el token temporal es de un solo uso');
});

test('código incorrecto: no crea sesión, cuenta el intento y queda en auditoría', async () => {
  const u = await conDosPasos();
  const { body } = await login(u);
  const r = await paso2(u, body.tokenTemporal, codigoMalo(u.secreto));
  assert.equal(r.status, 401);
  assert.match(r.body.message, /Te quedan 2 intentos/);
  assert.equal(r.body.token, undefined);
  assert.equal((await cuenta(u)).login_intentos, 1);
  const eventos = await auditoria(u, '2FA_CODIGO_INCORRECTO');
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].resultado, 'FALLO');
});

test('código repetido: no se puede usar dos veces', async () => {
  const u = await conDosPasos();
  // El código usado al activar tampoco sirve para ingresar.
  await ctx.db.query('UPDATE usuario_2fa SET ultimo_contador=? WHERE usuario_id=?', [totp.contadorActual(), u.id]);
  let { body } = await login(u);
  assert.equal((await paso2(u, body.tokenTemporal, codigo(u.secreto))).status, 401);

  const usado = codigo(u.secreto, 1);
  assert.equal((await paso2(u, body.tokenTemporal, usado)).status, 200);
  ({ body } = await login(u));
  const repetido = await paso2(u, body.tokenTemporal, usado);
  assert.equal(repetido.status, 401);
  assert.match(repetido.body.message, /ya utilizado/);
});

test('dos peticiones simultáneas con el mismo código: solo una entra', async () => {
  const u = await conDosPasos();
  await liberarContador(u);
  const { body } = await login(u);
  const c = codigo(u.secreto);
  const respuestas = await Promise.all([paso2(u, body.tokenTemporal, c), paso2(u, body.tokenTemporal, c)]);
  assert.equal(respuestas.filter((r) => r.status === 200).length, 1);
});

test('consumo atómico: de 15 usos simultáneos de un código solo gana uno', async () => {
  const servicio = require('../services/dosFactores.service');
  const u = await conDosPasos();
  await liberarContador(u);
  const { secreto_cifrado: cifrado } = await servicio.obtenerEstado(u.id);

  for (const c of [codigo(u.secreto), u.respaldo[0]]) {
    const r = await Promise.all(Array.from({ length: 15 }, () => servicio.consumirCodigo(u.id, cifrado, c)));
    assert.equal(r.filter(Boolean).length, 1);
  }
});

// ── Códigos de respaldo ────────────────────────────────────────
test('código de respaldo: sirve una sola vez', async () => {
  const u = await conDosPasos();
  const escrito = u.respaldo[2].toLowerCase().replace('-', ' ');

  let { body } = await login(u);
  const ok = await paso2(u, body.tokenTemporal, escrito);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.codigosRestantes, 7);
  assert.ok((await auditoria(u, 'LOGIN_OK')).some((f) => /respaldo/.test(f.detalle || '')));

  ({ body } = await login(u));
  assert.equal((await paso2(u, body.tokenTemporal, u.respaldo[2])).status, 401);
  assert.equal((await paso2(u, body.tokenTemporal, u.respaldo[3])).status, 200);
});

// ── Token temporal ─────────────────────────────────────────────
test('token temporal expirado, falso o reemplazado', async () => {
  const u = await conDosPasos();
  await liberarContador(u);
  const primero = (await login(u)).body.tokenTemporal;
  const segundo = (await login(u)).body.tokenTemporal;
  assert.equal((await paso2(u, primero, codigo(u.secreto))).status, 401, 'un login nuevo anula el anterior');
  assert.equal((await paso2(u, 'a'.repeat(64), codigo(u.secreto))).status, 401);

  await ctx.db.query('UPDATE usuario_2fa SET reto_expira_ms=? WHERE usuario_id=?', [Date.now() - 1000, u.id]);
  const vencido = await paso2(u, segundo, codigo(u.secreto));
  assert.equal(vencido.status, 401);
  assert.equal(vencido.body.reiniciar, true);
  assert.equal((await cuenta(u)).login_intentos, 0);
});

test('el token de recuperación de contraseña no sirve para acceder a la API', async () => {
  const u = await conDosPasos();
  const reset = jwt.sign({ id: u.id, scope: 'password_reset' }, process.env.JWT_SECRET, { expiresIn: '15m' });
  assert.equal((await perfil(reset)).status, 401);
});

// ── Bloqueo ────────────────────────────────────────────────────
test('bloqueo: tres códigos incorrectos bloquean la cuenta', async () => {
  const u = await conDosPasos();
  const { body } = await login(u);
  const malo = codigoMalo(u.secreto);
  assert.equal((await paso2(u, body.tokenTemporal, malo)).status, 401);
  assert.equal((await paso2(u, body.tokenTemporal, malo)).status, 401);
  assert.equal((await paso2(u, body.tokenTemporal, malo)).status, 423);

  await liberarContador(u);
  assert.equal((await paso2(u, body.tokenTemporal, codigo(u.secreto))).status, 423);
  assert.equal((await login(u)).status, 423, 'la contraseña correcta no desbloquea');
  assert.ok((await auditoria(u, 'LOGIN_BLOQUEADO')).length >= 1);

  await ctx.db.query('UPDATE usuarios SET login_bloqueado_hasta=? WHERE id=?', [new Date(Date.now() - 1000), u.id]);
  const nuevo = await login(u);
  assert.equal(nuevo.body.requiere2fa, true);
  assert.equal((await paso2(u, nuevo.body.tokenTemporal, codigo(u.secreto))).status, 200);
});

test('bloqueo: la contraseña correcta no reinicia el contador', async () => {
  const u = await conDosPasos();
  assert.equal((await login(u, 'Incorrecta1')).status, 401);
  let r = await login(u);
  assert.equal((await cuenta(u)).login_intentos, 1);
  assert.equal((await paso2(u, r.body.tokenTemporal, codigoMalo(u.secreto))).status, 401);
  r = await login(u);
  assert.equal((await cuenta(u)).login_intentos, 2);
  assert.equal((await paso2(u, r.body.tokenTemporal, codigoMalo(u.secreto))).status, 423);
});

test('bloqueo: peticiones simultáneas no superan los 3 intentos', async () => {
  const u = await crearUsuario();
  const original = bcrypt.compare;
  let comparaciones = 0;
  bcrypt.compare = (...args) => { comparaciones++; return original.apply(bcrypt, args); };
  try {
    const r = await Promise.all(Array.from({ length: 12 }, () => login(u, 'Incorrecta1')));
    assert.ok(comparaciones <= 3, `se comprobaron ${comparaciones} contraseñas`);
    assert.ok(r.every((x) => [401, 423].includes(x.status)));
  } finally {
    bcrypt.compare = original;
  }
  assert.equal((await login(u)).status, 423);
});

test('bloqueo: códigos incorrectos simultáneos', async () => {
  const u = await conDosPasos();
  const { body } = await login(u);
  const malo = codigoMalo(u.secreto);
  await Promise.all(Array.from({ length: 12 }, () => paso2(u, body.tokenTemporal, malo)));
  await new Promise((r) => setTimeout(r, 300)); // la auditoría se escribe aparte
  const probados = (await auditoria(u, '2FA_CODIGO_INCORRECTO')).length;
  assert.ok(probados >= 1 && probados <= 3, `se comprobaron ${probados} códigos`);
  assert.equal((await login(u)).status, 423);
});

test('sin 2FA el login funciona como antes y reinicia el contador', async () => {
  const u = await crearUsuario('ASISTENTE');
  await login(u, 'Incorrecta1');
  const r = await login(u);
  assert.equal(r.status, 200);
  assert.ok(r.body.token && r.body.refreshToken);
  assert.deepEqual(r.body.user.modulos, []);
  assert.equal((await cuenta(u)).login_intentos, 0);
});

// ── Permisos ───────────────────────────────────────────────────
test('permisos: solo el Super Admin gestiona el 2FA', async () => {
  for (const rol of ['ADMIN', 'ASISTENTE']) {
    const u = await crearUsuario(rol);
    const { body } = await login(u);
    for (const [accion, datos] of [
      ['estado'], ['iniciar', { password: CLAVE }], ['activar', { codigo: '123456' }],
      ['desactivar', { password: CLAVE, codigo: '123456' }],
    ]) {
      assert.equal((await gestion(u, body.token, accion, datos)).status, 403, `${rol} ${accion}`);
    }
    assert.ok((await auditoria(u, 'ACCESO_DENEGADO')).length >= 1);
    assert.equal((await fila('SELECT COUNT(*) AS n FROM usuario_2fa WHERE usuario_id=?', [u.id])).n, 0);
  }
  assert.equal((await llamar('GET', '/auth/2fa/estado')).status, 401);
});

test('permisos: se valida el rol en la base, no solo en el token', async () => {
  const u = await crearUsuario();
  const { body } = await login(u);
  await ctx.db.query("UPDATE usuarios SET rol='ADMIN' WHERE id=?", [u.id]);
  assert.equal((await gestion(u, body.token, 'iniciar', { password: CLAVE })).status, 403);
});

// ── Desactivación ──────────────────────────────────────────────
test('desactivación: exige contraseña y código, y borra los datos', async () => {
  const u = await conDosPasos();
  await liberarContador(u);
  const quitar = (password, c) => gestion(u, u.token, 'desactivar', { password, codigo: c });

  assert.equal((await gestion(u, u.token, 'desactivar', { password: CLAVE })).status, 400);
  assert.equal((await quitar('Incorrecta1', codigo(u.secreto))).status, 400);
  assert.equal((await quitar(CLAVE, codigoMalo(u.secreto))).status, 400);
  assert.equal((await gestion(u, u.token, 'estado')).body.activo, true);

  assert.equal((await quitar(CLAVE, codigo(u.secreto))).status, 200);
  for (const tabla of ['usuario_2fa', 'usuario_2fa_respaldo']) {
    assert.equal((await fila(`SELECT COUNT(*) AS n FROM ${tabla} WHERE usuario_id=?`, [u.id])).n, 0);
  }
  assert.ok((await login(u)).body.token);
  assert.equal((await auditoria(u, '2FA_DESACTIVADO')).length, 1);
});

test('desactivación con código de respaldo, y bloqueo por fallos', async () => {
  const u = await conDosPasos();
  const r = await gestion(u, u.token, 'desactivar', { password: CLAVE, codigo: u.respaldo[0] });
  assert.equal(r.status, 200);

  const v = await conDosPasos();
  const malo = { password: CLAVE, codigo: codigoMalo(v.secreto) };
  await gestion(v, v.token, 'desactivar', malo);
  await gestion(v, v.token, 'desactivar', malo);
  assert.equal((await gestion(v, v.token, 'desactivar', malo)).status, 423);
  assert.equal((await gestion(v, v.token, 'desactivar', { password: CLAVE, codigo: v.respaldo[0] })).status, 423);
});

// ── Límite de solicitudes ──────────────────────────────────────
test('límite de solicitudes en login, segundo paso y gestión', async () => {
  const repetir = async (n, fn) => {
    const estados = [];
    for (let i = 0; i < n; i++) estados.push((await fn()).status);
    return estados;
  };
  const ip = '192.0.2.10';
  const l = await repetir(51, () => llamar('POST', '/auth/login', { ip, body: {} }));
  assert.deepEqual([l[49], l[50]], [400, 429]);
  const p = await repetir(31, () => llamar('POST', '/auth/login/2fa', { ip, body: {} }));
  assert.deepEqual([p[29], p[30]], [400, 429]);

  const u = await crearUsuario();
  const { body } = await login(u);
  const g = await repetir(21, () => gestion(u, body.token, 'iniciar', {}));
  assert.deepEqual([g[19], g[20]], [400, 429]);
});

// ── Configuración y entradas inválidas ─────────────────────────
test('sin TOTP_ENC_KEY: se rechaza el 2FA y los demás usuarios entran', async () => {
  const conActivo = await conDosPasos();
  const sinActivo = await crearUsuario();
  const clave = process.env.TOTP_ENC_KEY;
  process.env.TOTP_ENC_KEY = '';
  try {
    assert.equal((await login(conActivo)).status, 503);
    const s = await login(sinActivo);
    assert.equal(s.status, 200);
    assert.equal((await gestion(sinActivo, s.body.token, 'iniciar', { password: CLAVE })).status, 503);
    assert.equal((await gestion(sinActivo, s.body.token, 'estado')).body.disponible, false);
  } finally {
    process.env.TOTP_ENC_KEY = clave;
  }
});

test('entradas inválidas', async () => {
  const r = await llamar('POST', '/auth/login/2fa', { ip: '192.0.2.20', crudo: '{"codigo": 654987' });
  assert.equal(r.status, 400);
  const t = await llamar('POST', '/auth/login/2fa', { ip: '192.0.2.20', body: { tokenTemporal: ['x'], codigo: 1 } });
  assert.equal(t.status, 400);
  const l = await llamar('POST', '/auth/login', { ip: '192.0.2.20', body: { username: 'x', password: 123 } });
  assert.equal(l.status, 400);
});

// ── Recuperación desde el servidor ─────────────────────────────
test('script de recuperación: quita el 2FA, cierra sesiones y audita', async () => {
  const u = await conDosPasos();
  const ejecutar = (...args) => promisify(execFile)(
    process.execPath, [path.join(ctx.raiz, 'scripts', 'restablecer-2fa.js'), ...args], { env: process.env }
  );

  await ejecutar(u.username); // sin --confirmar no cambia nada
  assert.equal((await perfil(u.token)).status, 200);

  const { stdout } = await ejecutar(u.username, '--confirmar');
  assert.match(stdout, /2FA eliminado/);
  assert.equal((await perfil(u.token)).status, 401);
  const r = await llamar('POST', '/auth/refresh', { body: { refreshToken: u.refreshToken } });
  assert.equal(r.status, 401);
  assert.ok((await login(u)).body.token);
  assert.equal((await auditoria(u, '2FA_RESTABLECIDO')).length, 1);
  await assert.rejects(ejecutar('no_existe', '--confirmar'), /No existe el usuario/);
});

// ── Registros ──────────────────────────────────────────────────
test('ni la consola ni la auditoría contienen secretos o códigos', async () => {
  const [eventos] = await ctx.db.query('SELECT detalle, ruta FROM auditoria');
  const [cifrados] = await ctx.db.query('SELECT secreto_cifrado AS v FROM usuario_2fa');
  const [hashes] = await ctx.db.query('SELECT codigo_hash AS v FROM usuario_2fa_respaldo');
  const texto = [...registros, ...eventos.map((e) => `${e.detalle} ${e.ruta}`)].join('\n');
  assert.ok(sensibles.size > 20);
  for (const valor of [...sensibles, ...cifrados.map((f) => f.v), ...hashes.map((f) => f.v), CLAVE, '654987']) {
    assert.ok(!texto.includes(valor), 'se encontró un valor sensible en los registros');
  }
});
