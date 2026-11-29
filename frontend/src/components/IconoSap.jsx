/**
 * Icono de SAP Transferencia: las letras "SAP" entre dos flechas de ida y vuelta.
 * Dibujado con trazos para que se vea igual en cualquier equipo.
 * Acepta size y color como los iconos de react-icons.
 */
export default function IconoSap({ size = 24, color = 'currentColor' }) {
  const lado = Math.round(size * 1.35); // las letras necesitan algo más de espacio
  return (
    <svg
      width={lado}
      height={lado}
      viewBox="0 0 48 48"
      fill="none"
      stroke={color}
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Flecha de envío */}
      <path d="M9 9H39M34 4.5L39.5 9L34 13.5" />
      {/* S */}
      <path d="M13 19.8C12.2 18.2 10.8 17.5 9.2 17.5C6.8 17.5 5.2 18.8 5.2 20.7C5.2 22.7 7 23.4 9.2 24C11.5 24.6 13.2 25.5 13.2 27.4C13.2 29.3 11.5 30.5 9.2 30.5C7.2 30.5 5.7 29.6 5 28" />
      {/* A */}
      <path d="M17.8 30.5L24 17.5L30.2 30.5M20.2 26H27.8" />
      {/* P */}
      <path d="M35.2 30.5V17.5H39.3C41.8 17.5 43.4 19.1 43.4 21.4C43.4 23.7 41.8 25.2 39.3 25.2H35.2" />
      {/* Flecha de regreso */}
      <path d="M39 39H9M14 34.5L8.5 39L14 43.5" />
    </svg>
  );
}
