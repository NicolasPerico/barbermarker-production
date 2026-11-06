import { percentChange } from "@/lib/period";

/**
 * Indicador com comparação ao período anterior.
 * `inverse`: para despesas e cancelamentos, subir é ruim (seta vermelha).
 */
export function Stat({
  label,
  value,
  current,
  previous,
  hint,
  inverse = false,
}: {
  label: string;
  value: string;
  current?: number;
  previous?: number;
  hint?: string;
  inverse?: boolean;
}) {
  const change = current !== undefined && previous !== undefined ? percentChange(current, previous) : undefined;
  const good = change !== undefined && change !== null && (inverse ? change < 0 : change > 0);
  const bad = change !== undefined && change !== null && (inverse ? change > 0 : change < 0);
  return (
    <div className="rounded-lg border border-ink-600 bg-ink-800 px-5 py-4">
      <p className="text-sm text-neutral-400">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</p>
      {change !== undefined && (
        <p className={`mt-1 text-xs ${good ? "text-emerald-300" : bad ? "text-red-300" : "text-neutral-500"}`}>
          {change === null ? "sem base no período anterior" : change === 0 ? "igual ao período anterior" : `${change > 0 ? "+" : ""}${change}% vs. período anterior`}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}
