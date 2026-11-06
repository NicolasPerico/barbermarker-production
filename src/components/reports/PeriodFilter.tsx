import { PERIOD_PRESETS, type Period } from "@/lib/period";

/** Filtro de período por GET (funciona sem JavaScript). `keep` preserva os outros filtros da página. */
export function PeriodFilter({
  period,
  keep = {},
  children,
}: {
  period: Period;
  keep?: Record<string, string | undefined>;
  children?: React.ReactNode;
}) {
  return (
    <form className="no-print flex flex-wrap items-end gap-3" aria-label="Período">
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label className="grid gap-1.5 text-sm text-neutral-300">
        Período
        <select name="periodo" defaultValue={period.preset} className="field w-auto">
          {Object.entries(PERIOD_PRESETS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
          <option value="personalizado">Escolher datas</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm text-neutral-300">
        De
        <input type="date" name="de" defaultValue={period.from} className="field w-auto" />
      </label>
      <label className="grid gap-1.5 text-sm text-neutral-300">
        Até
        <input type="date" name="ate" defaultValue={period.to} className="field w-auto" />
      </label>
      {children}
      <button className="btn-ghost">Aplicar</button>
      <p className="w-full text-xs text-neutral-500">As datas só valem com “Escolher datas”. Máximo de um ano.</p>
    </form>
  );
}
