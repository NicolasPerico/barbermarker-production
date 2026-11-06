import { stockLevel } from "@/lib/stock";

const TONE = {
  out: "bg-red-500/15 text-red-300",
  low: "bg-brass/15 text-brass-300",
  ok: "bg-ink-600 text-neutral-200",
} as const;

export function StockBadge({ quantity, minStock, unit }: { quantity: number; minStock: number; unit: string }) {
  const level = stockLevel(quantity, minStock);
  const label = level === "out" ? "Sem estoque" : level === "low" ? `${quantity} ${unit} · baixo` : `${quantity} ${unit}`;
  return <span className={`rounded-full px-2.5 py-1 text-xs tabular-nums ${TONE[level]}`}>{label}</span>;
}
