import { hmToMin, minToHm, zonedToUtc } from "./time";

export type Window = { start: string; end: string }; // "HH:MM" locais
export type Interval = { start: Date; end: Date };

/** Interseção de duas listas de janelas (ex.: expediente do profissional ∩ horário da barbearia). */
export function intersectWindows(a: Window[], b: Window[]): Window[] {
  const out: Window[] = [];
  for (const x of a) {
    for (const y of b) {
      const s = Math.max(hmToMin(x.start), hmToMin(y.start));
      const e = Math.min(hmToMin(x.end), hmToMin(y.end));
      if (s < e) out.push({ start: minToHm(s), end: minToHm(e) });
    }
  }
  return out.sort((p, q) => hmToMin(p.start) - hmToMin(q.start));
}

/** Janelas de um mesmo dia que se sobrepõem ou têm início depois do fim são inválidas. */
export function windowsAreValid(ws: Window[]): boolean {
  const sorted = [...ws].sort((p, q) => hmToMin(p.start) - hmToMin(q.start));
  for (let i = 0; i < sorted.length; i++) {
    if (hmToMin(sorted[i].start) >= hmToMin(sorted[i].end)) return false;
    if (i > 0 && hmToMin(sorted[i].start) < hmToMin(sorted[i - 1].end)) return false;
  }
  return true;
}

/**
 * Horários livres de um dia. Um horário vale se o atendimento inteiro (duração real do serviço)
 * cabe numa janela de trabalho, não encosta em nenhum período ocupado e começa depois de now + antecedência.
 */
export function computeSlots(input: {
  date: string;
  timezone: string;
  windows: Window[];
  busy: Interval[];
  durationMin: number;
  stepMin: number;
  now: Date;
  minLeadMin: number;
}): Date[] {
  const { date, timezone, durationMin, stepMin } = input;
  if (durationMin <= 0 || stepMin <= 0) return [];
  const earliest = +input.now + input.minLeadMin * 60_000;
  const dur = durationMin * 60_000;
  const step = stepMin * 60_000;
  const slots: Date[] = [];

  for (const w of input.windows) {
    const ws = +zonedToUtc(date, w.start, timezone);
    const we = +zonedToUtc(date, w.end, timezone);
    for (let t = ws; t + dur <= we; t += step) {
      if (t < earliest) continue;
      const end = t + dur;
      const clash = input.busy.some((b) => +b.start < end && +b.end > t);
      if (!clash) slots.push(new Date(t));
    }
  }
  return slots.sort((p, q) => +p - +q);
}
