import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  FiX, FiShield, FiLock, FiEye, FiEyeOff, FiCheck, FiCopy, FiDownload,
  FiSmartphone, FiAlertCircle, FiKey,
} from 'react-icons/fi';
import api from '../api/axios';
import './ChangePasswordModal.css';
import './DosPasosModal.css';

const PASOS = ['Contraseña', 'Escanear', 'Respaldo'];
const APLICACIONES = ['Google Authenticator', 'Microsoft Authenticator', 'Authy'];

const agrupar = (texto) => texto.match(/.{1,4}/g).join(' ');
const mensajeDe = (err, porDefecto) => err.response?.data?.message || porDefecto;

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

function Pasos({ actual }) {
  return (
    <ol className="d2-pasos">
      {PASOS.map((nombre, i) => (
        <li key={nombre} className={i < actual ? 'hecho' : i === actual ? 'actual' : ''}>
          <span>{i < actual ? <FiCheck size={13} /> : i + 1}</span>
          {nombre}
        </li>
      ))}
    </ol>
  );
}

/** Activar o desactivar la verificación en dos pasos (solo Super Admin). */
export default function DosPasosModal({ onClose }) {
  const [estado, setEstado]       = useState(null);
  const [paso, setPaso]           = useState('inicio'); // inicio | password | qr
  const [alta, setAlta]           = useState(null);     // { secreto, uri, qr }
  const [codigos, setCodigos]     = useState(null);     // respaldo, se muestran una sola vez
  const [guardados, setGuardados] = useState(false);
  const [password, setPassword]   = useState('');
  const [verPass, setVerPass]     = useState(false);
  const [codigo, setCodigo]       = useState('');
  const [error, setError]         = useState('');
  const [aviso, setAviso]         = useState('');
  const [enviando, setEnviando]   = useState(false);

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

  const limpiar = () => { setPassword(''); setCodigo(''); setError(''); setAviso(''); setVerPass(false); };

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
    window.dispatchEvent(new Event('dos-pasos-cambio'));
    cargar();
  });

  const desactivar = enviar(async () => {
    await api.post('/auth/2fa/desactivar', { password, codigo });
    limpiar();
    window.dispatchEvent(new Event('dos-pasos-cambio'));
    await cargar();
    setAviso('La verificación en dos pasos quedó desactivada.');
  });

  const copiarCodigos = async () => {
    setAviso(await copiar(codigos.join('\n')) ? 'Códigos copiados.' : 'No se pudo copiar. Selecciónalos a mano.');
  };

  const copiarClave = async () => {
    setAviso(await copiar(alta.secreto) ? 'Clave copiada.' : 'No se pudo copiar. Escríbela a mano.');
  };

  const descargarCodigos = () => {
    const contenido = [
      'Control Interno - Códigos de respaldo (verificación en dos pasos)',
      `Generados: ${new Date().toLocaleString('es-HN')}`,
      'Cada código sirve una sola vez. Guárdalos en un lugar seguro.',
      '',
      ...codigos,
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([contenido], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'codigos-respaldo-control-interno.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const activo = !!estado?.activo;
  const fase = codigos ? 'codigos' : !estado ? 'cargando' : activo ? 'activo' : paso;

  const subtitulo = {
    cargando: 'Consultando el estado…',
    inicio:   'Un código de tu teléfono además de la contraseña',
    password: 'Confirma tu identidad para empezar',
    qr:       'Vincula tu aplicación de autenticación',
    codigos:  'Guarda tus códigos antes de terminar',
    activo:   'Estado de la protección de tu cuenta',
  }[fase];

  const mensajes = (
    <>
      {error && <div className="cp-error d2-mensaje" role="alert"><FiAlertCircle size={15} /> <span>{error}</span></div>}
      {aviso && <div className="d2-ok d2-mensaje" role="status"><FiCheck size={15} /> <span>{aviso}</span></div>}
    </>
  );

  const botonCerrar = (etiqueta = 'Cancelar') => (
    <button type="button" className="btn-secondary" onClick={onClose} disabled={enviando}>{etiqueta}</button>
  );

  const campoPassword = (
    <div className="cp-field">
      <label htmlFor="d2-password">Contraseña actual</label>
      <div className="cp-input-wrap">
        <FiLock size={14} className="cp-icon" />
        <input
          id="d2-password"
          type={verPass ? 'text' : 'password'}
          placeholder="Tu contraseña actual"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={enviando}
          autoFocus={fase === 'password'}
        />
        <button type="button" className="cp-eye" onClick={() => setVerPass((v) => !v)} aria-label="Mostrar contraseña">
          {verPass ? <FiEyeOff size={14} /> : <FiEye size={14} />}
        </button>
      </div>
    </div>
  );

  return createPortal(
    <div className="modal-overlay d2-fondo">
      <div className="cp-modal d2-modal" role="dialog" aria-modal="true" aria-labelledby="d2-titulo">

        <div className="cp-header">
          <div className="cp-header-icon"><FiShield size={18} /></div>
          <div>
            <h2 id="d2-titulo">{codigos ? 'Verificación activada' : 'Verificación en dos pasos'}</h2>
            <p>{subtitulo}</p>
          </div>
          {!codigos && (
            <button type="button" className="cp-close" onClick={onClose} disabled={enviando} aria-label="Cerrar">
              <FiX size={16} />
            </button>
          )}
        </div>

        {fase === 'cargando' && (
          <div className="cp-body">
            {mensajes}
            {!error && <p className="d2-texto">Cargando…</p>}
            <div className="cp-footer">{botonCerrar('Cerrar')}</div>
          </div>
        )}

        {/* ── Inactiva ── */}
        {fase === 'inicio' && (
          <div className="cp-body">
            {mensajes}
            <div className="d2-estado d2-estado--off">
              <div className="d2-estado-icono"><FiShield size={22} /></div>
              <div>
                <strong>Protección desactivada</strong>
                <span>Tu cuenta solo está protegida por la contraseña.</span>
              </div>
            </div>
            {estado.disponible ? (
              <>
                <p className="d2-texto">Antes de continuar, instala en tu teléfono una de estas aplicaciones:</p>
                <ul className="d2-apps">
                  {APLICACIONES.map((a) => <li key={a}><FiSmartphone size={14} /> {a}</li>)}
                </ul>
              </>
            ) : (
              <div className="cp-error d2-mensaje">
                <FiAlertCircle size={15} /> <span>Falta configurar la variable TOTP_ENC_KEY en el servidor.</span>
              </div>
            )}
            <div className="cp-footer">
              {botonCerrar()}
              <button type="button" className="btn-primary" disabled={!estado.disponible}
                onClick={() => { limpiar(); setPaso('password'); }}>
                <FiShield size={14} /> Activar
              </button>
            </div>
          </div>
        )}

        {fase === 'password' && (
          <form onSubmit={iniciar} className="cp-body">
            <Pasos actual={0} />
            {campoPassword}
            {mensajes}
            <div className="cp-footer">
              {botonCerrar()}
              <button type="submit" className="btn-primary" disabled={enviando || !password}>
                {enviando ? 'Verificando…' : <><FiCheck size={14} /> Continuar</>}
              </button>
            </div>
          </form>
        )}

        {fase === 'qr' && alta && (
          <form onSubmit={activar} className="cp-body">
            <Pasos actual={1} />
            <p className="d2-texto d2-centrado">En tu aplicación toca <strong>+</strong> y escanea este código.</p>
            <img className="d2-qr" src={alta.qr} alt="Código QR para la aplicación de autenticación" />
            <div className="d2-clave">
              <span>¿No puedes escanearlo? Escribe esta clave (basada en tiempo):</span>
              <div>
                <code>{agrupar(alta.secreto)}</code>
                <button type="button" onClick={copiarClave} title="Copiar clave" aria-label="Copiar clave">
                  <FiCopy size={15} />
                </button>
              </div>
              <a href={alta.uri}><FiSmartphone size={13} /> ¿Estás en el teléfono? Abrir en la aplicación</a>
            </div>
            <div className="cp-field">
              <label htmlFor="d2-codigo">Código de 6 dígitos de la aplicación</label>
              <div className="cp-input-wrap">
                <input
                  id="d2-codigo"
                  className="d2-codigo"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  placeholder="000000"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value.replace(/[^\d ]/g, ''))}
                  disabled={enviando}
                />
              </div>
            </div>
            {mensajes}
            <div className="cp-footer">
              {botonCerrar()}
              <button type="submit" className="btn-primary" disabled={enviando || codigo.replace(/\s/g, '').length !== 6}>
                {enviando ? 'Verificando…' : <><FiCheck size={14} /> Activar</>}
              </button>
            </div>
          </form>
        )}

        {/* ── Códigos de respaldo (una sola vez) ── */}
        {fase === 'codigos' && (
          <div className="cp-body">
            <Pasos actual={2} />
            <p className="d2-texto">
              Estos <strong>8 códigos de respaldo</strong> sirven para entrar si pierdes el teléfono,
              cada uno una sola vez. <strong>No se volverán a mostrar.</strong>
            </p>
            <ol className="d2-codigos">
              {codigos.map((c) => <li key={c}><code>{c}</code></li>)}
            </ol>
            <div className="d2-dos-botones">
              <button type="button" className="btn-secondary" onClick={copiarCodigos}><FiCopy size={14} /> Copiar</button>
              <button type="button" className="btn-secondary" onClick={descargarCodigos}><FiDownload size={14} /> Descargar</button>
            </div>
            {mensajes}
            <label className="d2-casilla">
              <input type="checkbox" checked={guardados} onChange={(e) => setGuardados(e.target.checked)} />
              <span>Ya guardé mis códigos</span>
            </label>
            <div className="cp-footer">
              <button type="button" className="btn-primary d2-ancho" disabled={!guardados} onClick={onClose}>
                <FiCheck size={14} /> Finalizar
              </button>
            </div>
          </div>
        )}

        {/* ── Activa ── */}
        {fase === 'activo' && (
          <form onSubmit={desactivar} className="cp-body">
            <div className="d2-estado d2-estado--on">
              <div className="d2-estado-icono"><FiShield size={22} /></div>
              <div>
                <strong>Tu cuenta está protegida</strong>
                <span>
                  {estado.activadoEn
                    ? `Activada el ${new Date(estado.activadoEn).toLocaleDateString('es-HN')}`
                    : 'Verificación activa'}
                </span>
              </div>
            </div>

            <div className="d2-respaldo">
              <div>
                <span><FiKey size={13} /> Códigos de respaldo</span>
                <strong>{estado.codigosRestantes} de 8</strong>
              </div>
              <div className={`d2-barra${estado.codigosRestantes <= 2 ? ' d2-barra--baja' : ''}`}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <i key={i} className={i < estado.codigosRestantes ? 'lleno' : ''} />
                ))}
              </div>
              {estado.codigosRestantes <= 2 && (
                <small>Quedan pocos. Desactiva y vuelve a activar para generar otros.</small>
              )}
            </div>

            <h3 className="d2-seccion"><span>Desactivar</span></h3>
            {campoPassword}
            <div className="cp-field">
              <label htmlFor="d2-codigo">Código de la aplicación o de respaldo</label>
              <div className="cp-input-wrap">
                <FiSmartphone size={14} className="cp-icon" />
                <input
                  id="d2-codigo"
                  placeholder="000000 o XXXXX-XXXXX"
                  autoComplete="one-time-code"
                  maxLength={12}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  disabled={enviando}
                />
              </div>
            </div>
            {mensajes}
            <div className="cp-footer">
              {botonCerrar()}
              <button type="submit" className="btn-primary d2-peligro" disabled={enviando || !password || !codigo.trim()}>
                {enviando ? 'Verificando…' : <><FiLock size={14} /> Desactivar</>}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
