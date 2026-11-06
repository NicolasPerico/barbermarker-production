export type Status = "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELED" | "NO_SHOW";

export const ACTIVE_STATUSES: Status[] = ["PENDING", "CONFIRMED", "IN_PROGRESS"];

const TRANSITIONS: Record<Status, Status[]> = {
  PENDING: ["CONFIRMED", "IN_PROGRESS", "CANCELED", "NO_SHOW"],
  CONFIRMED: ["IN_PROGRESS", "COMPLETED", "CANCELED", "NO_SHOW"],
  IN_PROGRESS: ["COMPLETED", "CANCELED"],
  COMPLETED: [],
  CANCELED: [],
  NO_SHOW: [],
};

export function canTransition(from: Status, to: Status, startsAt: Date, now: Date): boolean {
  if (!TRANSITIONS[from].includes(to)) return false;
  // Só dá para marcar falta depois que o horário começou.
  if (to === "NO_SHOW" && +startsAt > +now) return false;
  return true;
}

export function nextStatuses(from: Status, startsAt: Date, now: Date): Status[] {
  return TRANSITIONS[from].filter((to) => canTransition(from, to, startsAt, now));
}

/** Cliente cancela só agendamento ainda não iniciado e respeitando a antecedência mínima da barbearia. */
export function canClientCancel(a: { status: Status; startsAt: Date }, minNoticeMin: number, now: Date): boolean {
  if (a.status !== "PENDING" && a.status !== "CONFIRMED") return false;
  return +a.startsAt - +now >= minNoticeMin * 60_000;
}
