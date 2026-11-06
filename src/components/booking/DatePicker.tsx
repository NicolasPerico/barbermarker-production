"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";

const WD = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONTH = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Faixa com os próximos dias + campo de data. Trocar o dia já recarrega os horários (sem botão "ver horários"),
 * e a tela de carregamento cobre a espera — o cliente nunca vê horários do dia anterior.
 */
/** baseHref: endereço atual sem a data (ex.: /barbearias/x?servico=a&profissional=b); a data entra como &data=. */
export function DatePicker({ value, min, max, baseHref, closedWeekdays = [] }: { value: string; min: string; max: string; baseHref: string; closedWeekdays?: number[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const strip = useRef<HTMLDivElement>(null);
  const days = Array.from({ length: 21 }, (_, i) => addDays(min, i)).filter((d) => d <= max);

  useEffect(() => {
    // Centraliza o dia escolhido só dentro da faixa (sem rolar a página).
    const s = strip.current;
    const el = s?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (s && el) s.scrollTo({ left: el.offsetLeft - s.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [value]);

  const go = (d: string) => {
    if (!d || d === value || d < min || d > max) return;
    start(() => router.push(`${baseHref}${baseHref.includes("?") ? "&" : "?"}data=${d}`, { scroll: false }));
  };

  return (
    <div aria-busy={pending}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => go(addDays(value, -1))} disabled={value <= min} className="rounded-full border border-ink-600 p-2 transition-colors hover:border-[var(--accent)] disabled:opacity-30" aria-label="Dia anterior">
          <Icon name="chevronLeft" size={18} />
        </button>
        <div ref={strip} className="bm-scroll relative flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto px-1 py-2">
          {days.map((d) => {
            const dt = new Date(`${d}T12:00:00Z`);
            const wd = dt.getUTCDay();
            const active = d === value;
            const closed = closedWeekdays.includes(wd);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={active}
                onClick={() => go(d)}
                className={`flex w-16 shrink-0 snap-center flex-col items-center rounded-xl border px-2 py-2.5 transition-all ${
                  active
                    ? "scale-105 border-[var(--accent)] bg-[var(--accent)] text-ink shadow-[0_6px_24px_-8px_var(--accent)]"
                    : closed
                      ? "border-ink-700 text-neutral-600"
                      : "border-ink-600 bg-ink-800 hover:-translate-y-0.5 hover:border-[var(--accent)]"
                }`}
              >
                <span className={`text-[11px] uppercase tracking-wider ${active ? "text-ink/70" : "text-neutral-500"}`}>{d === min ? "hoje" : WD[wd]}</span>
                <span className="font-display text-2xl font-bold leading-tight">{dt.getUTCDate()}</span>
                <span className={`text-[11px] ${active ? "text-ink/70" : "text-neutral-500"}`}>{closed ? "fechado" : MONTH[dt.getUTCMonth()]}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => go(addDays(value, 1))} disabled={value >= max} className="rounded-full border border-ink-600 p-2 transition-colors hover:border-[var(--accent)] disabled:opacity-30" aria-label="Próximo dia">
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
      <label className="mt-3 inline-flex items-center gap-2 text-sm text-neutral-400">
        <Icon name="calendar" size={16} />
        Outra data:
        <input type="date" value={value} min={min} max={max} onChange={(e) => go(e.target.value)} className="field w-auto py-1.5 text-sm" />
      </label>
    </div>
  );
}
