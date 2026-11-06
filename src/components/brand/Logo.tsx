// Símbolo: um B de traço único, cortado por listras diagonais de poste de barbeiro.
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="BarberMarker" fill="none">
      <rect width="32" height="32" rx="7" fill="#D9A441" />
      <g stroke="#09090B" strokeOpacity=".18" strokeWidth="2">
        <path d="M-4 12 20 -12M-4 20 28 -12M-4 28 36 -12M4 36 36 4M12 36 36 12" />
      </g>
      <path
        d="M10.5 7v18M10.5 7h7.2a4.4 4.4 0 0 1 0 8.8H10.5m0 0h8.3a4.6 4.6 0 0 1 0 9.2h-8.3"
        stroke="#09090B"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      {!compact && <span className="font-display text-[22px] font-bold tracking-wide text-bone">BARBERMARKER</span>}
    </span>
  );
}
