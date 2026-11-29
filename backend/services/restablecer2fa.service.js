/**
 * Quita el 2FA a un usuario que perdió el teléfono y los códigos de respaldo.
 * Solo lo usa scripts/restablecer-2fa.js: no está expuesto por HTTP.
 *
 * @param {object} conn  conexión de mysql2/promise
 */
async function restablecer2fa(conn, username, operador = 'desconocido') {
  await conn.beginTransaction();
  try {
    const [usuarios] = await conn.query(
      'SELECT id, nombre, username FROM usuarios WHERE username=? FOR UPDATE', [username]
    );
    if (!usuarios.length) throw new Error(`No existe el usuario "${username}"`);
    const user = usuarios[0];

    await conn.query('DELETE FROM usuario_2fa_respaldo WHERE usuario_id=?', [user.id]);
    const [borrado] = await conn.query('DELETE FROM usuario_2fa WHERE usuario_id=?', [user.id]);

    // Cierra sus sesiones y quita un posible bloqueo.
    await conn.query(
      `UPDATE usuarios SET sesion_version = sesion_version + 1,
              login_intentos=0, login_bloqueado_hasta=NULL WHERE id=?`,
      [user.id]
    );
    const [sesiones] = await conn.query(
      'UPDATE refresh_tokens SET revoked=1 WHERE usuario_id=? AND revoked=0', [user.id]
    );

    await conn.query(
      `INSERT INTO auditoria (usuario_id, usuario_nombre, accion, modulo, detalle, ip, resultado)
       VALUES (?, ?, '2FA_RESTABLECIDO', 'auth', ?, 'servidor', 'EXITO')`,
      [user.id, user.nombre, `2FA restablecido con el script del servidor (operador: ${operador})`]
    );

    await conn.commit();
    return { usuario: user.username, tenia2fa: borrado.affectedRows > 0, sesionesCerradas: sesiones.affectedRows };
  } catch (err) {
    await conn.rollback();
    throw err;
  }
}

module.exports = restablecer2fa;
