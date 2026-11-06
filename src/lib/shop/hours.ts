import { hmToMin } from "../scheduling/time";

export type Hours = { weekday: number; opensAt: string; closesAt: string };

export const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

export type OpenState =
  | { open: true; closingSoon: boolean; until: string }
  | { open: false; next: { label: string; at: string } | null };

/**
 * Situação agora, pelo horário da barbearia: aberta (até quando, e se fecha em menos de 1 h)
 * ou fechada (e quando abre). Sem nenhum horário cadastrado devolve null (a página não mostra o selo).
 */
export function openState(hours: Hours[], weekday: number, hm: string): OpenState | null {
  if (!hours.length) return null;
  const now = hmToMin(hm);
  const today = hours.find((h) => h.weekday === weekday);
  if (today && now >= hmToMin(today.opensAt) && now < hmToMin(today.closesAt)) {
    return { open: true, closingSoon: hmToMin(today.closesAt) - now <= 60, until: today.closesAt };
  }
  if (today && now < hmToMin(today.opensAt)) return { open: false, next: { label: "hoje", at: today.opensAt } };
  for (let i = 1; i <= 7; i++) {
    const wd = (weekday + i) % 7;
    const h = hours.find((x) => x.weekday === wd);
    if (h) return { open: false, next: { label: i === 1 ? "amanhã" : WEEKDAY_SHORT[wd], at: h.opensAt } };
  }
  return { open: false, next: null };
}
