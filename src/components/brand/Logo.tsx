// Proposta A — Navalha, com geometria e cor do SVG original.
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" role="img" aria-label="BarberMarker" fill="none">
      <g fill="#F2691B" transform="translate(92 192)">
        <path
          fillRule="evenodd"
          transform="rotate(-45)"
          d="M-18,-60 A18,18 0 0 1 18,-60 V0 A18,18 0 0 1 -18,0 Z M7,0 A7,7 0 1 0 -7,0 A7,7 0 1 0 7,0 Z"
        />
        <path
          transform="rotate(45)"
          d="M-16,-34 L-16,-170 Q-16,-180 -6,-180 L24,-180 Q40,-180 40,-164 L40,-74 Q40,-34 0,-34 Z"
        />
      </g>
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
