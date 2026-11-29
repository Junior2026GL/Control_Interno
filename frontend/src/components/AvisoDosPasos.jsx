import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiShield } from 'react-icons/fi';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import './AvisoDosPasos.css';

/** Aviso del panel para el Super Admin mientras no tenga activo el 2FA. */
export default function AvisoDosPasos() {
  const { user } = useContext(AuthContext);
  const [mostrar, setMostrar] = useState(false);
  const esSuperAdmin = user?.rol === 'SUPER_ADMIN';

  useEffect(() => {
    if (!esSuperAdmin) return;
    api.get('/auth/2fa/estado')
      .then(({ data }) => setMostrar(!data.activo))
      .catch(() => { /* sin aviso si no se puede consultar */ });
  }, [esSuperAdmin]);

  if (!esSuperAdmin || !mostrar) return null;

  return (
    <div className="aviso-2fa" role="status">
      <FiShield size={22} />
      <p>
        <strong>Proteja su cuenta.</strong> La verificación en dos pasos no está activada.
      </p>
      <Link to="/seguridad-2fa" className="aviso-2fa-btn">Activar</Link>
    </div>
  );
}
