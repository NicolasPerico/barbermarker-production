import { db } from "@/lib/db";
import { fmtDayShort, fmtTime } from "@/lib/format";
import { needsReminder, reminderWindow } from "@/lib/scheduling/reminders";
import { notifyUsers } from "./notify";

/**
 * Enfileira lembretes de agendamentos que começam nas próximas 24 h.
 * O "claim" (reminderSentAt de nulo para agora) dentro da transação garante um lembrete só,
 * mesmo com duas execuções da tarefa ao mesmo tempo.
 */
export async function queueAppointmentReminders(now = new Date(), batch = 200): Promise<number> {
  const { from, to } = reminderWindow(now);
  const candidates = await db.appointment.findMany({
    where: {
      status: { in: ["CONFIRMED", "PENDING"] },
      startsAt: { gte: from, lte: to },
      reminderSentAt: null,
      barbershop: { status: "ACTIVE" },
    },
    orderBy: { startsAt: "asc" },
    take: batch,
    select: {
      id: true,
      status: true,
      startsAt: true,
      createdAt: true,
      reminderSentAt: true,
      clientId: true,
      barbershopId: true,
      service: { select: { name: true } },
      barbershop: { select: { name: true, timezone: true, addressLine: true, city: true } },
      professional: { select: { displayName: true, user: { select: { name: true } } } },
    },
  });

  let queued = 0;
  for (const a of candidates) {
    if (!needsReminder(a, now)) continue;
    const ok = await db.$transaction(async (tx) => {
      const claim = await tx.appointment.updateMany({
        where: { id: a.id, reminderSentAt: null, status: { in: ["CONFIRMED", "PENDING"] } },
        data: { reminderSentAt: now },
      });
      if (claim.count !== 1) return false;

      const tz = a.barbershop.timezone;
      const where = [a.barbershop.addressLine, a.barbershop.city].filter(Boolean).join(", ");
      await notifyUsers(tx, [
        {
          userId: a.clientId,
          barbershopId: a.barbershopId,
          event: "appointment.reminder",
          title: "Lembrete do seu horário",
          body:
            `${a.service.name} com ${a.professional.displayName ?? a.professional.user.name} na ${a.barbershop.name}, ` +
            `${fmtDayShort(a.startsAt, tz)} às ${fmtTime(a.startsAt, tz)}.` +
            (where ? ` Endereço: ${where}.` : "") +
            " Se não puder ir, cancele pelo app para liberar o horário.",
          dedupeKey: `appt:${a.id}:reminder`,
          email: { cta: { label: "Ver meus agendamentos", path: "/meus-agendamentos" } },
        },
      ]);
      return true;
    });
    if (ok) queued++;
  }
  return queued;
}
