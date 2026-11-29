import { useState, useContext } from 'react';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  FiUser, FiLock, FiEye, FiEyeOff, FiAlertCircle, FiAlertTriangle, FiShield,
  FiArrowRight, FiArrowLeft, FiKey, FiSmartphone,
} from 'react-icons/fi';
import './Login.css';

export default function Login() {
  const [username, setUsername]   = useState('');
  const [password, setPassword]   = useState('');
  const [showPass, setShowPass]   = useState(false);
  const [loading,  setLoading]    = useState(false);
  const sessionExpired = new URLSearchParams(window.location.search).get('expired') === '1';
  const [error,    setError]      = useState(sessionExpired ? 'Tu sesión ha expirado. Inicia sesión nuevamente.' : '');
  const [bloqueado, setBloqueado] = useState(false);
  const [reto,        setReto]        = useState(null); // token temporal del segundo paso
  const [codigo,      setCodigo]      = useState('');
  const [usarRespaldo, setUsarRespaldo] = useState(false);
  const { login }    = useContext(AuthContext);
  const navigate     = useNavigate();

  const volverAlInicio = () => {
    setReto(null);
    setCodigo('');
    setPassword('');
    setUsarRespaldo(false);
  };

  const entrar = (data) => {
    login(data.user, data.token, data.refreshToken);
    navigate('/dashboard');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBloqueado(false);
    setLoading(true);
    try {
      if (reto) {
        const res = await api.post('/auth/login/2fa', { tokenTemporal: reto, codigo });
        entrar(res.data);
        return;
      }
      const res = await api.post('/auth/login', { username, password });
      if (res.data.requiere2fa) {
        setReto(res.data.tokenTemporal);
        setPassword('');
        return;
      }
      entrar(res.data);
    } catch (err) {
      const isBloqueado = err.response?.status === 423 || err.response?.data?.bloqueado;
      setBloqueado(!!isBloqueado);
      setError(err.response?.data?.message || 'Credenciales incorrectas. Intente de nuevo.');
      setCodigo('');
      if (reto && (isBloqueado || err.response?.data?.reiniciar)) volverAlInicio();
    } finally {
      setLoading(false);
    }
  };

  const codigoCompleto = codigo.replace(/[\s-]/g, '').length === (usarRespaldo ? 10 : 6);
  const errorPill = error && (
    <div className={`lg-error${bloqueado ? ' lg-error--bloqueo' : ''}`} role="alert">
      {bloqueado ? <FiAlertTriangle size={17} /> : <FiAlertCircle size={17} />}
      <span>{error}</span>
    </div>
  );

  return (
    <div className="lg-page">

      {/* ── Portada institucional ── */}
      <div className="lg-hero">
        <div className="lg-hero-texto">
          <span className="lg-hero-linea" />
          <h2>Sistema de Control Interno</h2>
          <p>Pagaduría Especial</p>
        </div>
      </div>

      {/* ── Formulario ── */}
      <main className="lg-panel">
        <div className="lg-caja" key={reto ? 'codigo' : 'credenciales'}>

          <div className="lg-marca">
            <img src="/logo-congreso.png.png" alt="Congreso Nacional" />
            <span>SCICN</span>
          </div>

          <header className="lg-encabezado">
            {reto && <div className="lg-icono"><FiShield size={26} /></div>}
            <h1>{reto ? 'Verificación' : 'Iniciar sesión'}</h1>
            <p>
              {!reto && 'Ingresa tus credenciales para continuar'}
              {reto && (usarRespaldo
                ? 'Escribe uno de tus códigos de respaldo'
                : 'Escribe el código de tu aplicación de autenticación')}
            </p>
          </header>

          <form onSubmit={handleSubmit} className="lg-form" noValidate>

            {reto ? (
              <>
                <div className="lg-campo">
                  <label htmlFor="codigo">{usarRespaldo ? 'Código de respaldo' : 'Código de 6 dígitos'}</label>
                  <div className="lg-entrada lg-entrada--codigo">
                    <input
                      key={usarRespaldo ? 'respaldo' : 'app'}
                      id="codigo"
                      type="text"
                      inputMode={usarRespaldo ? 'text' : 'numeric'}
                      autoComplete="one-time-code"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={usarRespaldo ? 12 : 7}
                      placeholder={usarRespaldo ? 'XXXXX-XXXXX' : '000000'}
                      value={codigo}
                      onChange={e => setCodigo(e.target.value)}
                      disabled={loading}
                      autoFocus
                    />
                  </div>
                </div>

                {errorPill}

                <button type="submit" className="lg-boton" disabled={loading || !codigoCompleto}>
                  {loading
                    ? <><span className="lg-girando" /> Verificando…</>
                    : <>Verificar <FiArrowRight size={18} /></>
                  }
                </button>

                <button type="button" className="lg-boton-alterno" disabled={loading}
                  onClick={() => { setUsarRespaldo(v => !v); setCodigo(''); setError(''); }}>
                  {usarRespaldo
                    ? <><FiSmartphone size={16} /> Usar el código de la aplicación</>
                    : <><FiKey size={16} /> Usar un código de respaldo</>}
                </button>

                <button type="button" className="lg-enlace lg-volver" disabled={loading}
                  onClick={() => { volverAlInicio(); setError(''); setBloqueado(false); }}>
                  <FiArrowLeft size={15} /> Volver
                </button>
              </>
            ) : (
              <>
                <div className="lg-campo">
                  <label htmlFor="username">Usuario</label>
                  <div className="lg-entrada">
                    <FiUser className="lg-entrada-icono" size={18} />
                    <input
                      id="username"
                      type="text"
                      placeholder="Ingresa tu usuario"
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="username"
                    />
                  </div>
                </div>

                <div className="lg-campo">
                  <label htmlFor="password">Contraseña</label>
                  <div className="lg-entrada">
                    <FiLock className="lg-entrada-icono" size={18} />
                    <input
                      id="password"
                      type={showPass ? 'text' : 'password'}
                      placeholder="Ingresa tu contraseña"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      required
                      disabled={loading}
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="lg-ver"
                      onClick={() => setShowPass(v => !v)}
                      tabIndex={-1}
                      aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPass ? <FiEyeOff size={18} /> : <FiEye size={18} />}
                    </button>
                  </div>
                  <a href="/forgot-password" className="lg-enlace lg-olvido">¿Olvidaste tu contraseña?</a>
                </div>

                {errorPill}

                <button type="submit" className="lg-boton" disabled={loading}>
                  {loading
                    ? <><span className="lg-girando" /> Verificando…</>
                    : <>Iniciar sesión <FiArrowRight size={18} /></>
                  }
                </button>
              </>
            )}
          </form>

          <footer className="lg-pie">
            <span className="lg-seguro"><FiLock size={12} /> Acceso restringido a personal autorizado</span>
            <span>© 2026 Sistema Control Interno · v1.0.0</span>
          </footer>
        </div>
      </main>
    </div>
  );
}
