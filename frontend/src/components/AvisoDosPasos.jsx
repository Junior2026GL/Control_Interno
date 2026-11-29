import { useContext, useEffect, useState } from 'react';
import { FiShield } from 'react-icons/fi';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import DosPasosModal from './DosPasosModal';
import './AvisoDosPasos.css';

/** Aviso del panel para el Super Admin mientras no tenga activo el 2FA. */
export default function AvisoDosPasos() {
  const { user } = useContext(AuthContext);
  const [mostrar, setMostrar] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const esSuperAdmin = user?.rol === 'SUPER_ADMIN';

  useEffect(() => {
    if (!esSuperAdmin) return undefined;
    const consultar = () => api.get('/auth/2fa/estado')
      .then(({ data }) => setMostrar(!data.activo))
      .catch(() => { /* sin aviso si no se puede consultar */ });
    consultar();
    window.addEventListener('dos-pasos-cambio', consultar);
    return () => window.removeEventListener('dos-pasos-cambio', consultar);
  }, [esSuperAdmin]);

  if (!esSuperAdmin) return null;

  // La ventana no depende del aviso: al activar, el aviso se oculta pero ella sigue abierta.
  return (
    <>
      {mostrar && (
        <div className="aviso-2fa" role="status">
          <FiShield size={22} />
          <p>
            <strong>Proteja su cuenta.</strong> La verificación en dos pasos no está activada.
          </p>
          <button type="button" className="aviso-2fa-btn" onClick={() => setAbierto(true)}>Activar</button>
        </div>
      )}
      {abierto && <DosPasosModal onClose={() => setAbierto(false)} />}
    </>
  );
}
