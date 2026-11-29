import { useState, useEffect } from 'react';
import {
  FiShield, FiLock, FiAlertCircle, FiCheck, FiCopy, FiDownload, FiSmartphone, FiCheckCircle,
} from 'react-icons/fi';
import api from '../api/axios';
import Navbar from '../components/Navbar';
import './DosPasos.css';

const agrupar = (texto) => texto.match(/.{1,4}/g).join(' ');

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

const mensajeDe = (err, porDefecto) => err.response?.data?.message || porDefecto;

export default function DosPasos() {
  const [estado, setEstado]     = useState(null);
  const [paso, setPaso]         = useState('inicio'); // inicio | password | qr
  const [alta, setAlta]         = useState(null);     // { secreto, uri, qr }
  const [codigos, setCodigos]   = useState(null);     // respaldo, se muestran una sola vez
  const [guardados, setGuardados] = useState(false);
  const [password, setPassword] = useState('');
  const [codigo, setCodigo]     = useState('');
  const [error, setError]       = useState('');
  const [aviso, setAviso]       = useState('');
  const [enviando, setEnviando] = useState(false);

  const cargar = async () => {
    try {
      const { data } = await api.get('/auth/2fa/estado');
      setEstado(data);
    } catch (err) {
      setError(mensajeDe(err, 'No se pudo consultar el estado.'));
    }
  };

  useEffect(() => { cargar(); }, []);

  // Evita perder los códigos de respaldo al recargar o cerrar la pestaña.
  useEffect(() => {
    if (!codigos) return undefined;
    const advertir = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', advertir);
    return () => window.removeEventListener('beforeunload', advertir);
  }, [codigos]);

  const limpiar = () => { setPassword(''); setCodigo(''); setError(''); setAviso(''); };

  const enviar = (accion) => async (e) => {
    e.preventDefault();
    setError('');
    setAviso('');
    setEnviando(true);
    try {
      await accion();
    } catch (err) {
      setCodigo('');
      setError(mensajeDe(err, 'No se pudo completar la operación.'));
    } finally {
      setEnviando(false);
    }
  };

  const iniciar = enviar(async () => {
    const { data } = await api.post('/auth/2fa/iniciar', { password });
    limpiar();
    setAlta(data);
    setPaso('qr');
  });

  const activar = enviar(async () => {
    const { data } = await api.post('/auth/2fa/activar', { codigo });
    // La sesión actual recibe tokens nuevos; las demás quedan cerradas.
    localStorage.setItem('token', data.token);
    localStorage.setItem('refreshToken', data.refreshToken);
    window.dispatchEvent(new Event('sesion-renovada'));
    limpiar();
    setAlta(null);
    setPaso('inicio');
    setGuardados(false);
    setCodigos(data.codigosRespaldo);
    cargar();
  });

  const desactivar = enviar(async () => {
    await api.post('/auth/2fa/desactivar', { password, codigo });
    limpiar();
    await cargar();
    setAviso('La verificación en dos pasos quedó desactivada.');
  });

  const textoCodigos = () => [
    'Control Interno - Códigos de respaldo (verificación en dos pasos)',
    `Generados: ${new Date().toLocaleString('es-HN')}`,
    'Cada código sirve una sola vez. Guárdelos en un lugar seguro.',
    '',
    ...codigos,
  ].join('\r\n');

  const copiarCodigos = async () => {
    setAviso(await copiar(codigos.join('\n')) ? 'Códigos copiados.' : 'No se pudo copiar. Selecciónelos a mano.');
  };

  const descargarCodigos = () => {
    const url = URL.createObjectURL(new Blob([textoCodigos()], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'codigos-respaldo-control-interno.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copiarClave = async () => {
    setAviso(await copiar(alta.secreto) ? 'Clave copiada.' : 'No se pudo copiar. Escríbala a mano.');
  };

  const campoPassword = (
    <label className="d2-campo">
      <span>Contraseña</span>
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="current-password"
        required
        disabled={enviando}
      />
    </label>
  );

  return (
    <div className="app-shell">
      <Navbar />
      <main className="d2-main">
        <section className="d2-card">
          <header className="d2-header">
            <div className="d2-header-icono"><FiShield size={24} /></div>
            <div>
              <h2>Verificación en dos pasos</h2>
              <p>Un código de su teléfono además de la contraseña</p>
            </div>
          </header>

          <div className="d2-cuerpo">
            {error && <div className="d2-error" role="alert"><FiAlertCircle size={16} /> <span>{error}</span></div>}
            {aviso && !codigos && <div className="d2-aviso" role="status"><FiCheck size={16} /> <span>{aviso}</span></div>}

            {!estado && !error && <p>Cargando…</p>}

            {estado && !estado.disponible && (
              <div className="d2-error">
                <FiAlertCircle size={16} />
                <span>Falta configurar la variable TOTP_ENC_KEY en el servidor.</span>
              </div>
            )}

            {/* ── Inactivo ── */}
            {estado && !estado.activo && estado.disponible && paso === 'inicio' && (
              <>
                <span className="d2-estado d2-estado--off">Inactiva</span>
                <p>
                  Al activarla, para iniciar sesión necesitará su contraseña y el código de 6 dígitos
                  de <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong> o <strong>Authy</strong>.
                </p>
                <p>Instale una de esas aplicaciones en su teléfono antes de continuar.</p>
                <button type="button" className="d2-btn" onClick={() => { limpiar(); setPaso('password'); }}>
                  <FiShield size={16} /> Activar
                </button>
              </>
            )}

            {estado && !estado.activo && paso === 'password' && (
              <form onSubmit={iniciar} className="d2-form">
                <h3>1. Confirme su contraseña</h3>
                {campoPassword}
                <div className="d2-acciones">
                  <button type="button" className="d2-btn d2-btn--secundario" onClick={() => { limpiar(); setPaso('inicio'); }}>
                    Cancelar
                  </button>
                  <button type="submit" className="d2-btn" disabled={enviando || !password}>
                    {enviando ? 'Verificando…' : 'Continuar'}
                  </button>
                </div>
              </form>
            )}

            {estado && !estado.activo && paso === 'qr' && alta && (
              <form onSubmit={activar} className="d2-form">
                <h3>2. Agregue la cuenta en su aplicación</h3>
                <p>Escanee el código QR con la aplicación de autenticación.</p>
                <img className="d2-qr" src={alta.qr} alt="Código QR para la aplicación de autenticación" />
                <p>¿No puede escanearlo? Escriba esta clave a mano (tipo: basada en tiempo):</p>
                <div className="d2-clave">
                  <code>{agrupar(alta.secreto)}</code>
                  <button type="button" className="d2-btn d2-btn--secundario" onClick={copiarClave}>
                    <FiCopy size={14} /> Copiar
                  </button>
                </div>
                <a className="d2-enlace" href={alta.uri}>
                  <FiSmartphone size={14} /> ¿Está en su teléfono? Abrir en la aplicación
                </a>

                <h3>3. Escriba el código de 6 dígitos</h3>
                <label className="d2-campo">
                  <span>Código de la aplicación</span>
                  <input
                    className="d2-input-codigo"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={7}
                    placeholder="000000"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value.replace(/[^\d ]/g, ''))}
                    disabled={enviando}
                    required
                  />
                </label>
                <div className="d2-acciones">
                  <button type="button" className="d2-btn d2-btn--secundario" onClick={() => { limpiar(); setAlta(null); setPaso('inicio'); }}>
                    Cancelar
                  </button>
                  <button type="submit" className="d2-btn" disabled={enviando || codigo.replace(/\s/g, '').length !== 6}>
                    {enviando ? 'Verificando…' : 'Activar'}
                  </button>
                </div>
              </form>
            )}

            {/* ── Activo ── */}
            {estado?.activo && (
              <>
                <span className="d2-estado d2-estado--on"><FiCheckCircle size={14} /> Activa</span>
                <p>
                  {estado.activadoEn && <>Activada el {new Date(estado.activadoEn).toLocaleDateString('es-HN')}. </>}
                  Códigos de respaldo disponibles: <strong>{estado.codigosRestantes} de 8</strong>.
                </p>
                {estado.codigosRestantes <= 2 && (
                  <div className="d2-error">
                    <FiAlertCircle size={16} />
                    <span>Le quedan pocos códigos. Desactive y vuelva a activar para generar otros.</span>
                  </div>
                )}

                <form onSubmit={desactivar} className="d2-form d2-form--separado">
                  <h3>Desactivar</h3>
                  {campoPassword}
                  <label className="d2-campo">
                    <span>Código de la aplicación o de respaldo</span>
                    <input
                      autoComplete="one-time-code"
                      maxLength={12}
                      value={codigo}
                      onChange={(e) => setCodigo(e.target.value)}
                      disabled={enviando}
                      required
                    />
                  </label>
                  <div className="d2-acciones">
                    <button type="submit" className="d2-btn d2-btn--peligro" disabled={enviando || !password || !codigo.trim()}>
                      <FiLock size={14} /> {enviando ? 'Verificando…' : 'Desactivar'}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </section>
      </main>

      {/* ── Códigos de respaldo (una sola vez) ── */}
      {codigos && (
        <div className="d2-overlay">
          <div className="d2-modal" role="dialog" aria-modal="true" aria-labelledby="d2-titulo-codigos">
            <h3 id="d2-titulo-codigos"><FiCheckCircle size={18} /> Verificación activada</h3>
            <p>
              Guarde estos <strong>8 códigos de respaldo</strong>. Sirven para entrar si pierde el teléfono,
              cada uno una sola vez. <strong>No se volverán a mostrar.</strong>
            </p>
            <ol className="d2-codigos">
              {codigos.map((c) => <li key={c}><code>{c}</code></li>)}
            </ol>
            <div className="d2-acciones d2-acciones--centro">
              <button type="button" className="d2-btn d2-btn--secundario" onClick={copiarCodigos}>
                <FiCopy size={14} /> Copiar
              </button>
              <button type="button" className="d2-btn d2-btn--secundario" onClick={descargarCodigos}>
                <FiDownload size={14} /> Descargar
              </button>
            </div>
            {aviso && <div className="d2-aviso" role="status"><FiCheck size={16} /> <span>{aviso}</span></div>}
            <label className="d2-casilla">
              <input type="checkbox" checked={guardados} onChange={(e) => setGuardados(e.target.checked)} />
              <span>Ya guardé mis códigos</span>
            </label>
            <button type="button" className="d2-btn d2-btn--ancho" disabled={!guardados} onClick={() => { setCodigos(null); setAviso(''); }}>
              Finalizar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
