/**
 * Uso (solo en el servidor):
 *   npm run 2fa:restablecer -- <usuario>              muestra lo que se hará
 *   npm run 2fa:restablecer -- <usuario> --confirmar  lo ejecuta
 */
const path = require('path');
const os = require('os');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mysql = require('mysql2/promise');
const restablecer2fa = require('../services/restablecer2fa.service');

async function main() {
  const [username, bandera] = process.argv.slice(2);
  if (!username) {
    console.error('Uso: npm run 2fa:restablecer -- <usuario> [--confirmar]');
    process.exit(1);
  }
  if (bandera !== '--confirmar') {
    console.log(`Se quitará el 2FA de "${username}" en la base ${process.env.DB_NAME} (${process.env.DB_HOST}),`);
    console.log('se cerrarán sus sesiones y se quitará el bloqueo. Para ejecutarlo agregue --confirmar.');
    return;
  }

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  try {
    const r = await restablecer2fa(conn, username, os.userInfo().username);
    console.log(r.tenia2fa ? `2FA eliminado de "${r.usuario}".` : `"${r.usuario}" no tenía 2FA.`);
    console.log(`Sesiones cerradas: ${r.sesionesCerradas}. El evento quedó en auditoría.`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('No se pudo restablecer:', err.message);
  process.exit(1);
});
