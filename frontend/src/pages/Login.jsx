import { useState, useContext } from 'react';
import api from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import {
  LuUserRound, LuCircleAlert, LuTriangleAlert, LuShieldCheck, LuArrowRight, LuKeyRound,
} from 'react-icons/lu';
import {
  PiUserDuotone, PiLockKeyDuotone, PiShieldCheckDuotone, PiEyeDuotone, PiEyeSlashDuotone,
} from 'react-icons/pi';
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
    <div className={`error-pill${bloqueado ? ' error-pill--locked' : ''}`}>
      {bloqueado ? <LuTriangleAlert size={17} /> : <LuCircleAlert size={17} />}
      <span>{error}</span>
    </div>
  );

  return (
    <div className="login-bg">

      {/* ── Panel izquierdo ── */}
      <div className="login-left">
        <div className="login-left-texto">
          <span className="login-left-linea" />
          <h2>Sistema de Control Interno</h2>
          <p>Pagaduría Especial</p>
        </div>
      </div>

      {/* ── Panel derecho ── */}
      <div className="login-right">
        <div className="login-card">
          <div className="card-accent" />

          <div className="login-header">
            <div className="logo-ring">
              {reto ? <LuShieldCheck size={26} strokeWidth={1.8} /> : <LuUserRound size={26} strokeWidth={1.8} />}
            </div>
            <span className="system-badge">SCICN</span>
            <h1>{reto ? 'Verificación' : 'Iniciar Sesión'}</h1>
            <span className="subtitle">
              {!reto && 'Ingresa tus credenciales'}
              {reto && (usarRespaldo
                ? 'Escribe uno de tus códigos de respaldo'
                : 'Escribe el código de tu aplicación de autenticación')}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="login-form" noValidate>

            {reto ? (
              <>
                <div className="field-group">
                  <label htmlFor="codigo">{usarRespaldo ? 'Código de respaldo' : 'Código de 6 dígitos'}</label>
                  <div className="field-wrap">
                    <PiShieldCheckDuotone className="field-icon" />
                    <input
                      key={usarRespaldo ? 'respaldo' : 'app'}
                      id="codigo"
                      className="input-codigo"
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

                <button type="submit" className="login-btn" disabled={loading || !codigoCompleto}>
                  {loading
                    ? <><span className="btn-spinner" /> Verificando…</>
                    : <>Verificar <LuArrowRight className="btn-flecha" size={16} /></>
                  }
                </button>

                <div className="forgot-row dos-pasos-enlaces">
                  <button type="button" className="forgot-link" disabled={loading}
                    onClick={() => { setUsarRespaldo(v => !v); setCodigo(''); setError(''); }}>
                    {usarRespaldo ? 'Usar el código de la aplicación' : 'Usar un código de respaldo'}
                  </button>
                  <button type="button" className="forgot-link" disabled={loading}
                    onClick={() => { volverAlInicio(); setError(''); setBloqueado(false); }}>
                    Volver
                  </button>
                </div>
              </>
            ) : (
              <>
            <div className="field-group">
              <label htmlFor="username">Usuario</label>
              <div className="field-wrap">
                <PiUserDuotone className="field-icon" />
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

            <div className="field-group">
              <label htmlFor="password">Contraseña</label>
              <div className="field-wrap">
                <PiLockKeyDuotone className="field-icon" />
                <input
                  id="password"
                  type={showPass ? 'text' : 'password'}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="toggle-pass"
                  onClick={() => setShowPass(v => !v)}
                  tabIndex={-1}
                  aria-label={showPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPass ? <PiEyeSlashDuotone size={21} /> : <PiEyeDuotone size={21} />}
                </button>
              </div>
            </div>

            {errorPill}

            <button type="submit" className="login-btn" disabled={loading}>
              {loading
                ? <><span className="btn-spinner" /> Verificando…</>
                : <>Iniciar Sesión <LuArrowRight className="btn-flecha" size={16} /></>
              }
            </button>

            <div className="forgot-row">
              <a href="/forgot-password" className="forgot-link"><LuKeyRound size={14} /> ¿Olvidaste tu contraseña?</a>
            </div>
              </>
            )}
          </form>

          <footer className="login-footer">
            © 2026 Sistema Control Interno&nbsp;· Todos los derechos reservados
            <span className="login-version">v1.0.0</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
