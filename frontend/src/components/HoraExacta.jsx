import { FiClock } from 'react-icons/fi';

/* Horas exactas (sin minutos): de 5:00 AM a 11:00 PM y después 12:00 AM a 4:00 AM */
const HORAS_EXACTAS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4]
  .map(h => String(h).padStart(2, '0') + ':00');
const horaTxt = hhmm => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return String(h % 12 || 12).padStart(2, '0') + ':' + String(m || 0).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM');
};

/* Selector de hora exacta: una lista de horas y botones con las más usadas (se guarda como HH:MM).
   Usa los estilos .vs-hora de ViaticosSeguridad.css */
export default function HoraExacta({ valor, onCambio, rapidas }) {
  const antigua = valor && !HORAS_EXACTAS.includes(valor) ? valor : null;   // recibos viejos con minutos
  return (
    <div className="vs-hora">
      <div className="vs-icon-field">
        <FiClock size={15} className="vs-icon" />
        <select className="vs-input vs-has-icon vs-hora-select" value={valor || ''} onChange={e => onCambio(e.target.value)}>
          <option value="">Sin hora</option>
          {antigua && <option value={antigua}>{horaTxt(antigua)}</option>}
          {HORAS_EXACTAS.map(h => <option key={h} value={h}>{horaTxt(h)}</option>)}
        </select>
      </div>
      <div className="vs-hora-chips">
        {rapidas.map(h => (
          <button key={h} type="button" className={'vs-chip' + (valor === h ? ' vs-chip--on' : '')} onClick={() => onCambio(valor === h ? '' : h)}>
            {horaTxt(h)}
          </button>
        ))}
      </div>
    </div>
  );
}
