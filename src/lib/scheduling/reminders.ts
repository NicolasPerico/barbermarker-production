/** O lembrete sai quando faltam até 24 h para o horário. */
export const REMINDER_LEAD_MS = 24 * 3_600_000;
/** Com menos de 1 h de antecedência não vale mais lembrar. */
export const REMINDER_MIN_LEAD_MS = 3_600_000;
/** Quem marcou com menos de 3 h de antecedência acabou de receber a confirmação: não manda lembrete. */
export const REMINDER_SKIP_IF_BOOKED_WITHIN_MS = 3 * 3_600_000;

/** Janela de busca no banco: agendamentos que começam entre `from` e `to`. */
export function reminderWindow(now: Date): { from: Date; to: Date } {
  return { from: new Date(+now + REMINDER_MIN_LEAD_MS), to: new Date(+now + REMINDER_LEAD_MS) };
}

export function needsReminder(
  a: { status: string; startsAt: Date; createdAt: Date; reminderSentAt: Date | null },
  now: Date,
): boolean {
  if (a.reminderSentAt) return false;
  if (a.status !== "CONFIRMED" && a.status !== "PENDING") return false;
  const lead = +a.startsAt - +now;
  if (lead < REMINDER_MIN_LEAD_MS || lead > REMINDER_LEAD_MS) return false;
  return +a.startsAt - +a.createdAt > REMINDER_SKIP_IF_BOOKED_WITHIN_MS;
}
