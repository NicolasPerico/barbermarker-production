import type { Prisma } from "@prisma/client";
import { computeSlots, intersectWindows, type Window } from "@/lib/scheduling/slots";
import { addDays, isValidDate, todayIn, weekdayOf, zonedToUtc } from "@/lib/scheduling/time";

// PrismaClient e o cliente de transação têm os mesmos modelos: o cálculo roda dentro ou fora de uma transação.
type Client = Prisma.TransactionClient;

export const SLOT_STEP_MIN = 30;
export const MIN_LEAD_MIN = 30;
export const MAX_DAYS_AHEAD = 60;

/** A data pode ser agendada? (hoje até MAX_DAYS_AHEAD dias, no fuso da barbearia) */
export function isBookableDate(date: string, tz: string, now = new Date()): boolean {
  if (!isValidDate(date)) return false;
  const today = todayIn(tz, now);
  return date >= today && date <= addDays(today, MAX_DAYS_AHEAD);
}

/**
 * Horários livres de um profissional num dia:
 * expediente do profissional ∩ horário da barbearia, menos agendamentos ativos e bloqueios
 * (do profissional e da barbearia inteira).
 */
export async function availableSlots(
  c: Client,
  a: { barbershopId: string; timezone: string; membershipId: string; durationMin: number; date: string; now?: Date },
): Promise<Date[]> {
  const now = a.now ?? new Date();
  if (!isBookableDate(a.date, a.timezone, now)) return [];
  const weekday = weekdayOf(a.date);

  const [schedule, shopHours] = await Promise.all([
    c.workSchedule.findMany({ where: { membershipId: a.membershipId, weekday }, select: { startsAt: true, endsAt: true } }),
    c.businessHours.findMany({ where: { barbershopId: a.barbershopId }, select: { weekday: true, opensAt: true, closesAt: true } }),
  ]);
  if (!schedule.length) return [];

  let windows: Window[] = schedule.map((s) => ({ start: s.startsAt, end: s.endsAt }));
  // Sem nenhum horário cadastrado para a barbearia, vale só o expediente; com cadastro, dia ausente = fechado.
  if (shopHours.length) {
    const h = shopHours.find((x) => x.weekday === weekday);
    if (!h) return [];
    windows = intersectWindows(windows, [{ start: h.opensAt, end: h.closesAt }]);
  }
  if (!windows.length) return [];

  const from = zonedToUtc(a.date, "00:00", a.timezone);
  const to = zonedToUtc(addDays(a.date, 1), "00:00", a.timezone);

  const [appointments, blocks] = await Promise.all([
    c.appointment.findMany({
      where: {
        professionalId: a.membershipId,
        status: { notIn: ["CANCELED", "NO_SHOW"] },
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      select: { startsAt: true, endsAt: true },
    }),
    c.timeBlock.findMany({
      where: {
        barbershopId: a.barbershopId,
        OR: [{ membershipId: a.membershipId }, { membershipId: null }],
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      select: { startsAt: true, endsAt: true },
    }),
  ]);

  return computeSlots({
    date: a.date,
    timezone: a.timezone,
    windows,
    busy: [...appointments, ...blocks].map((b) => ({ start: b.startsAt, end: b.endsAt })),
    durationMin: a.durationMin,
    stepMin: SLOT_STEP_MIN,
    now,
    minLeadMin: MIN_LEAD_MIN,
  });
}
