/**
 * Prepara una base MySQL temporal y levanta la API contra ella.
 *
 * Requiere un MySQL LOCAL:
 *   TEST_DB_PORT (obligatoria), TEST_DB_HOST, TEST_DB_USER, TEST_DB_PASSWORD
 * Nunca usa la base de backend/.env ni la de Railway.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const raiz = path.join(__dirname, '..');

const conexion = {
  host: process.env.TEST_DB_HOST || '127.0.0.1',
  port: parseInt(process.env.TEST_DB_PORT || '', 10),
  user: process.env.TEST_DB_USER || 'root',
  password: process.env.TEST_DB_PASSWORD || '',
};

async function preparar() {
  if (!conexion.port) throw new Error('Defina TEST_DB_PORT con el puerto de un MySQL local para pruebas.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(conexion.host)) {
    throw new Error('Las pruebas solo se ejecutan contra un MySQL local.');
  }

  const base = `ci_test_${crypto.randomBytes(6).toString('hex')}`;
  const admin = await mysql.createConnection({ ...conexion, multipleStatements: true });
  await admin.query(`CREATE DATABASE ${base} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE ${base};`);
  await admin.query(fs.readFileSync(path.join(__dirname, 'esquema_base.sql'), 'utf8'));
  await admin.query(fs.readFileSync(path.join(raiz, 'migrate_2fa.sql'), 'utf8'));

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DB_HOST: conexion.host,
    DB_PORT: String(conexion.port),
    DB_USER: conexion.user,
    DB_PASSWORD: conexion.password,
    DB_NAME: base,
    JWT_SECRET: crypto.randomBytes(48).toString('hex'),
    TOTP_ENC_KEY: crypto.randomBytes(32).toString('hex'),
    TRUST_PROXY: '1', // cada prueba usa su propia IP para no compartir límites
    FRONTEND_URL: 'http://localhost:5173',
    OPENAI_API_KEY: 'clave-de-prueba',
  });
  // Fuera de backend/ para que dotenv no cargue el .env real.
  process.chdir(os.tmpdir());

  const app = require(path.join(raiz, 'app'));
  const pool = require(path.join(raiz, 'db'));
  const servidor = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const url = `http://127.0.0.1:${servidor.address().port}/api`;

  async function cerrar() {
    await new Promise((r) => servidor.close(r));
    await pool.promise().end();
    await admin.query(`DROP DATABASE ${base}`);
    await admin.end();
  }

  return { app, url, db: pool.promise(), raiz, cerrar };
}

module.exports = { preparar };
