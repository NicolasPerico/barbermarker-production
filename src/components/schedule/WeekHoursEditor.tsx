"use client";

import { useState } from "react";

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
// Semana começando na segunda, como o barbeiro pensa a escala.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

type Range = { start: string; end: string };
type Day = { on: boolean; ranges: [Range, Range] };
type Week = Record<number, Day>;

const EMPTY: Range = { start: "", end: "" };

// Horários de 15 em 15 minutos, das 05:00 às 23:45.
const TIMES = Array.from({ length: (24 - 5) * 4 }, (_, i) => {
  const m = 5 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

type Preset = { label: string; ranges: [Range, Range] };

const SCHEDULE_PRESETS: Preset[] = [
  { label: "08–12 e 13–18", ranges: [{ start: "08:00", end: "12:00" }, { start: "13:00", end: "18:00" }] },
  { label: "09–12 e 13–19", ranges: [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "19:00" }] },
  { label: "09–18 corrido", ranges: [{ start: "09:00", end: "18:00" }, EMPTY] },
  { label: "08–14 (meio período)", ranges: [{ start: "08:00", end: "14:00" }, EMPTY] },
];

const HOURS_PRESETS: Preset[] = [
  { label: "08–18", ranges: [{ start: "08:00", end: "18:00" }, EMPTY] },
  { label: "09–19", ranges: [{ start: "09:00", end: "19:00" }, EMPTY] },
  { label: "09–20", ranges: [{ start: "09:00", end: "20:00" }, EMPTY] },
  { label: "08–12 (sábado curto)", ranges: [{ start: "08:00", end: "12:00" }, EMPTY] },
];

function TimeSelect({
  value,
  onChange,
  label,
  allowEmpty,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  allowEmpty?: boolean;
  disabled?: boolean;
}) {
  // Mantém um horário salvo que não está na lista (ex.: 08:10).
  const options = value && !TIMES.includes(value) ? [...TIMES, value].sort() : TIMES;
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      disabled={disabled}
      className="field w-[6.5rem] px-2 py-2 tabular-nums disabled:opacity-40"
    >
      <option value="">{allowEmpty ? "—" : "--:--"}</option>
      {options.map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  );
}

/**
 * Escala da semana sem digitar: horários escolhidos em lista, modelos prontos aplicados
 * aos dias marcados e botão para copiar um dia para os outros.
 *
 * Gera os mesmos campos que o formulário antigo, então a ação do servidor não muda:
 * - mode "schedule": s-{dia}-{faixa} / e-{dia}-{faixa}, duas faixas (a segunda separa o almoço);
 * - mode "hours": o-{dia} / c-{dia}, uma faixa (horário da barbearia).
 */
export function WeekHoursEditor({
  mode,
  initial,
  reference,
}: {
  mode: "schedule" | "hours";
  /** Faixas salvas por dia da semana (0 = domingo). */
  initial: Record<number, Range[]>;
  /** Horário da barbearia, para o botão "usar o horário da barbearia" (só no modo schedule). */
  reference?: Record<number, Range>;
}) {
  const twoRanges = mode === "schedule";
  const presets = twoRanges ? SCHEDULE_PRESETS : HOURS_PRESETS;

  const [week, setWeek] = useState<Week>(() => {
    const w: Week = {};
    for (let d = 0; d < 7; d++) {
      const r = initial[d] ?? [];
      w[d] = { on: r.length > 0, ranges: [r[0] ?? EMPTY, r[1] ?? EMPTY] };
    }
    return w;
  });
  const [flash, setFlash] = useState<string | null>(null);

  const notify = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(null), 2500);
  };

  const update = (d: number, fn: (day: Day) => Day) => setWeek((w) => ({ ...w, [d]: fn(w[d]) }));

  const setRange = (d: number, i: 0 | 1, key: keyof Range, v: string) =>
    update(d, (day) => {
      const ranges: [Range, Range] = [{ ...day.ranges[0] }, { ...day.ranges[1] }];
      ranges[i][key] = v;
      return { ...day, ranges };
    });

  const toggleDay = (d: number) =>
    update(d, (day) => {
      if (day.on) return { ...day, on: false };
      // Ao ligar um dia vazio, copia o primeiro dia já preenchido para poupar cliques.
      const filled = DAY_ORDER.map((x) => week[x]).find((x) => x.on && x.ranges[0].start && x.ranges[0].end);
      return { on: true, ranges: day.ranges[0].start ? day.ranges : filled ? filled.ranges : day.ranges };
    });

  const setDays = (days: number[]) =>
    setWeek((w) => {
      const next: Week = { ...w };
      for (let d = 0; d < 7; d++) next[d] = { ...w[d], on: days.includes(d) };
      return next;
    });

  const applyPreset = (p: Preset) => {
    const targets = DAY_ORDER.filter((d) => week[d].on);
    if (targets.length === 0) {
      notify("Marque primeiro os dias de trabalho.");
      return;
    }
    setWeek((w) => {
      const next: Week = { ...w };
      for (const d of targets) next[d] = { on: true, ranges: [{ ...p.ranges[0] }, { ...p.ranges[1] }] };
      return next;
    });
    notify(`Aplicado a ${targets.length} dia${targets.length > 1 ? "s" : ""}. Confira e salve.`);
  };

  const copyToOthers = (from: number) => {
    const src = week[from];
    const targets = DAY_ORDER.filter((d) => d !== from && week[d].on);
    if (targets.length === 0) {
      notify("Marque os outros dias de trabalho para copiar.");
      return;
    }
    setWeek((w) => {
      const next: Week = { ...w };
      for (const d of targets) next[d] = { on: true, ranges: [{ ...src.ranges[0] }, { ...src.ranges[1] }] };
      return next;
    });
    notify(`${WEEKDAYS[from]} copiada para ${targets.map((d) => SHORT[d]).join(", ")}.`);
  };

  const useReference = () => {
    if (!reference) return;
    setWeek(() => {
      const next: Week = {};
      for (let d = 0; d < 7; d++) {
        const r = reference[d];
        next[d] = r ? { on: true, ranges: [{ ...r }, EMPTY] } : { on: false, ranges: [EMPTY, EMPTY] };
      }
      return next;
    });
    notify("Horário da barbearia copiado. Ajuste o almoço se precisar e salve.");
  };

  const nameStart = (d: number, i: number) => (twoRanges ? `s-${d}-${i}` : `o-${d}`);
  const nameEnd = (d: number, i: number) => (twoRanges ? `e-${d}-${i}` : `c-${d}`);

  return (
    <div className="grid gap-5">
      {/* Preenchimento rápido */}
      <div className="grid gap-3 rounded-lg border border-ink-600 bg-ink-900/60 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-1 text-neutral-400">1. Dias de trabalho:</span>
          {[
            { label: "Seg a Sex", days: [1, 2, 3, 4, 5] },
            { label: "Seg a Sáb", days: [1, 2, 3, 4, 5, 6] },
            { label: "Ter a Sáb", days: [2, 3, 4, 5, 6] },
            { label: "Todos", days: [0, 1, 2, 3, 4, 5, 6] },
          ].map((g) => (
            <button key={g.label} type="button" onClick={() => setDays(g.days)} className="rounded-full border border-ink-600 px-3 py-1 transition-colors hover:border-brass hover:text-brass-300">
              {g.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-1 text-neutral-400">2. Horário:</span>
          {presets.map((p) => (
            <button key={p.label} type="button" onClick={() => applyPreset(p)} className="rounded-full border border-brass/50 bg-brass/10 px-3 py-1 text-brass-300 transition-colors hover:bg-brass/20">
              {p.label}
            </button>
          ))}
          {reference && Object.keys(reference).length > 0 && (
            <button type="button" onClick={useReference} className="rounded-full border border-ink-600 px-3 py-1 transition-colors hover:border-brass hover:text-brass-300">
              Usar horário da barbearia
            </button>
          )}
        </div>
        <p className="text-xs text-neutral-500">
          Ou ajuste um dia abaixo e use “Copiar para os outros dias”.
        </p>
      </div>

      <p role="status" aria-live="polite" className={`min-h-5 text-sm text-brass-300 transition-opacity ${flash ? "opacity-100" : "opacity-0"}`}>
        {flash ?? " "}
      </p>

      {/* Dias */}
      <div className="grid gap-2">
        {DAY_ORDER.map((d) => {
          const day = week[d];
          return (
            <fieldset
              key={d}
              className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2.5 transition-colors ${
                day.on ? "border-ink-600 bg-ink-800" : "border-ink-700 bg-transparent"
              }`}
            >
              <legend className="sr-only">{WEEKDAYS[d]}</legend>
              <label className="flex w-28 shrink-0 cursor-pointer items-center gap-2">
                <input type="checkbox" checked={day.on} onChange={() => toggleDay(d)} className="h-4 w-4 accent-[#FF7518]" />
                <span className={`text-[15px] font-semibold ${day.on ? "" : "text-neutral-500"}`}>{WEEKDAYS[d]}</span>
              </label>

              {day.on ? (
                <>
                  <span className="flex items-center gap-1.5">
                    <TimeSelect value={day.ranges[0].start} onChange={(v) => setRange(d, 0, "start", v)} label={`${WEEKDAYS[d]}, início`} />
                    <span className="text-neutral-500">até</span>
                    <TimeSelect value={day.ranges[0].end} onChange={(v) => setRange(d, 0, "end", v)} label={`${WEEKDAYS[d]}, fim`} />
                  </span>
                  {twoRanges && (
                    <span className="flex items-center gap-1.5">
                      <span className="text-xs text-neutral-500">volta</span>
                      <TimeSelect value={day.ranges[1].start} onChange={(v) => setRange(d, 1, "start", v)} label={`${WEEKDAYS[d]}, volta do almoço`} allowEmpty />
                      <span className="text-neutral-500">até</span>
                      <TimeSelect value={day.ranges[1].end} onChange={(v) => setRange(d, 1, "end", v)} label={`${WEEKDAYS[d]}, fim depois do almoço`} allowEmpty />
                    </span>
                  )}
                  <button type="button" onClick={() => copyToOthers(d)} className="ml-auto text-xs text-brass-300 underline-offset-4 hover:underline">
                    Copiar para os outros dias
                  </button>
                </>
              ) : (
                <span className="text-sm text-neutral-500">{twoRanges ? "Folga" : "Fechado"}</span>
              )}

              {/* Campos enviados ao servidor: dia desligado vai em branco (folga/fechado). */}
              {(twoRanges ? [0, 1] : [0]).map((i) => (
                <span key={i} hidden>
                  <input type="hidden" name={nameStart(d, i)} value={day.on ? day.ranges[i].start : ""} />
                  <input type="hidden" name={nameEnd(d, i)} value={day.on ? day.ranges[i].end : ""} />
                </span>
              ))}
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
