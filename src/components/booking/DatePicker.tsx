"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Icon } from "@/components/ui/Icon";

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTH_LONG = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string) {
  return Math.round((+new Date(`${b}T12:00:00Z`) - +new Date(`${a}T12:00:00Z`)) / 86_400_000);
}

/**
 * Semana em grade de 7 colunas (sempre cabe na tela, sem faixa que estoura a largura),
 * com setas para trocar de semana e um campo para datas mais distantes.
 * Trocar o dia já recarrega os horários; a tela de carregamento cobre a espera.
 *
 * baseHref: endereço atual sem a data (ex.: /barbearias/x?servico=a&profissional=b); a data entra como &data=.
 */
export function DatePicker({ value, min, max, baseHref, closedWeekdays = [] }: { value: string; min: string; max: string; baseHref: string; closedWeekdays?: number[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  // Semanas contadas a partir de hoje: a primeira começa hoje, e cada uma tem 7 dias.
  const page = Math.max(0, Math.floor(daysBetween(min, value) / 7));
  const weekStart = addDays(min, page * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const prevWeek = page > 0 ? addDays(weekStart, -7) : null;
  const nextWeek = addDays(weekStart, 7) <= max ? addDays(weekStart, 7) : null;

  const first = new Date(`${days[0]}T12:00:00Z`);
  const last = new Date(`${days[6]}T12:00:00Z`);
  const label =
    first.getUTCMonth() === last.getUTCMonth()
      ? `${MONTH_LONG[first.getUTCMonth()]} de ${first.getUTCFullYear()}`
      : `${MONTH[first.getUTCMonth()]} – ${MONTH[last.getUTCMonth()]} de ${last.getUTCFullYear()}`;

  const go = (d: string | null) => {
    if (!d || d === value || d < min || d > max) return;
    start(() => router.push(`${baseHref}${baseHref.includes("?") ? "&" : "?"}data=${d}`, { scroll: false }));
  };

  return (
    <div aria-busy={pending} className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => go(prevWeek)}
          disabled={!prevWeek}
          className="rounded-full border border-ink-600 p-2 transition-colors hover:border-[var(--accent)] disabled:opacity-30"
          aria-label="Semana anterior"
        >
          <Icon name="chevronLeft" size={18} />
        </button>
        <p className="text-sm font-semibold text-neutral-300 first-letter:uppercase">{label}</p>
        <button
          type="button"
          onClick={() => go(nextWeek)}
          disabled={!nextWeek}
          className="rounded-full border border-ink-600 p-2 transition-colors hover:border-[var(--accent)] disabled:opacity-30"
          aria-label="Próxima semana"
        >
          <Icon name="chevronRight" size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {days.map((d) => {
          const dt = new Date(`${d}T12:00:00Z`);
          const wd = dt.getUTCDay();
          const active = d === value;
          const outOfRange = d > max;
          const closed = closedWeekdays.includes(wd);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={active}
              disabled={outOfRange}
              onClick={() => go(d)}
              className={`flex min-w-0 flex-col items-center rounded-xl border px-0.5 py-2 transition-all disabled:opacity-30 sm:py-2.5 ${
                active
                  ? "border-[var(--accent)] bg-[var(--accent)] text-ink shadow-[0_6px_24px_-8px_var(--accent)]"
                  : closed
                    ? "border-ink-700 text-neutral-600"
                    : "border-ink-600 bg-ink-800 hover:-translate-y-0.5 hover:border-[var(--accent)]"
              }`}
            >
              <span className={`text-[10px] uppercase tracking-wider sm:text-[11px] ${active ? "text-ink/70" : "text-neutral-500"}`}>
                {d === min ? "hoje" : WD[wd]}
              </span>
              <span className="font-display text-xl font-bold leading-tight sm:text-2xl">{dt.getUTCDate()}</span>
              <span className={`truncate text-[10px] sm:text-[11px] ${active ? "text-ink/70" : "text-neutral-500"}`}>
                {closed ? "fechado" : MONTH[dt.getUTCMonth()]}
              </span>
            </button>
          );
        })}
      </div>

      <label className="mt-3 inline-flex flex-wrap items-center gap-2 text-sm text-neutral-400">
        <Icon name="calendar" size={16} />
        Outra data:
        <input type="date" value={value} min={min} max={max} onChange={(e) => go(e.target.value)} className="field w-auto py-1.5 text-sm" />
      </label>
    </div>
  );
}
