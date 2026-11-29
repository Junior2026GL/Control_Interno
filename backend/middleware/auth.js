const { validarTokenAcceso } = require('../services/sesion.service');

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];

  if (!authHeader) return res.status(401).json({ message: 'Token requerido' });

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return res.status(401).json({ message: 'Formato de token inválido' });
  }

  try {
    req.user = await validarTokenAcceso(parts[1]);
  } catch (err) {
    if (err.code !== 'SESION_INVALIDA') {
      console.error('[auth] Error validando la sesión:', err.code || err.name);
      return res.status(500).json({ message: 'Error en el servidor' });
    }
    console.error('[auth] Token verification failed:', err.message);
    return res.status(401).json({ message: 'Token inválido o expirado. Por favor inicie sesión nuevamente.' });
  }
  next();
};

module.exports = verifyToken;
