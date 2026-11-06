import { addDays, isValidDate, todayIn, zonedToUtc } from "./scheduling/time";

// Períodos de relatório em datas locais da barbearia, com o período anterior de mesmo tamanho para comparar.

export const PERIOD_PRESETS = {
  hoje: "Hoje",
  "7d": "Últimos 7 dias",
  "30d": "Últimos 30 dias",
  mes: "Este mês",
  "mes-anterior": "Mês passado",
  ano: "Este ano",
} as const;
export type PeriodPreset = keyof typeof PERIOD_PRESETS;

export type Period = {
  preset: PeriodPreset | "personalizado";
  from: string; // inclusivo
  to: string; // inclusivo
  days: number;
  prevFrom: string;
  prevTo: string;
};

export const MAX_PERIOD_DAYS = 366;

function daysBetween(from: string, to: string): number {
  return Math.round((+new Date(`${to}T00:00:00Z`) - +new Date(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function build(preset: Period["preset"], from: string, to: string): Period {
  const days = daysBetween(from, to);
  // Mês passado compara com o mês anterior a ele inteiro; os demais, com a mesma quantidade de dias imediatamente antes.
  if (preset === "mes" || preset === "mes-anterior") {
    const prevMonthEnd = addDays(monthStart(from), -1);
    const prevFrom = monthStart(prevMonthEnd);
    const prevTo = preset === "mes" ? addDays(prevFrom, Math.min(days, daysBetween(prevFrom, prevMonthEnd)) - 1) : prevMonthEnd;
    return { preset, from, to, days, prevFrom, prevTo };
  }
  return { preset, from, to, days, prevFrom: addDays(from, -days), prevTo: addDays(from, -1) };
}

/** Lê ?periodo=… (ou ?de=…&ate=…) e devolve sempre um período válido. */
export function resolvePeriod(sp: { periodo?: string; de?: string; ate?: string }, tz: string, now = new Date()): Period {
  const today = todayIn(tz, now);
  if (sp.periodo === "personalizado" && isValidDate(sp.de) && isValidDate(sp.ate) && sp.de <= sp.ate) {
    const to = sp.ate > today ? today : sp.ate;
    const from = daysBetween(sp.de, to) > MAX_PERIOD_DAYS ? addDays(to, -(MAX_PERIOD_DAYS - 1)) : sp.de;
    if (from <= to) return build("personalizado", from, to);
  }
  const preset = (Object.hasOwn(PERIOD_PRESETS, sp.periodo ?? "") ? sp.periodo : "mes") as PeriodPreset;
  switch (preset) {
    case "hoje":
      return build(preset, today, today);
    case "7d":
      return build(preset, addDays(today, -6), today);
    case "30d":
      return build(preset, addDays(today, -29), today);
    case "mes-anterior": {
      const end = addDays(monthStart(today), -1);
      return build(preset, monthStart(end), end);
    }
    case "ano":
      return build(preset, `${today.slice(0, 4)}-01-01`, today);
    default:
      return build("mes", monthStart(today), today);
  }
}

/** Variação percentual; null quando não há base para comparar. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}

/** Período em datas locais → intervalo de instantes [from, to) para consultas. */
export function periodRange(from: string, to: string, tz: string): { from: Date; to: Date } {
  return { from: zonedToUtc(from, "00:00", tz), to: zonedToUtc(addDays(to, 1), "00:00", tz) };
}
