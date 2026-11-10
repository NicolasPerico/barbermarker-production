// Proposta B — Encaixe: duas peças complementares com espaço entre elas.
export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="32 32 192 192" role="img" aria-label="BarberMarker" fill="none">
      <path
        d="M40 40H160L208 88V112H168V104L144 80H80V120H40Z M216 216H96L48 168V144H88V152L112 176H176V136H216Z"
        fill="#FF7518"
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
