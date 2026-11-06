import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { buildIcs } from "@/lib/integrations";
import { appointmentCalendarEvent } from "@/server/calendar";

export const dynamic = "force-dynamic";

/** Arquivo .ics do agendamento. Só o próprio cliente baixa; qualquer outro recebe 404. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Não encontrado", { status: 404 });
  const { id } = await params;

  const appt = await db.appointment.findFirst({
    where: { id, clientId: user.id },
    include: {
      barbershop: { select: { name: true, addressLine: true, city: true, state: true } },
      service: { select: { name: true } },
      professional: { select: { displayName: true, user: { select: { name: true } } } },
    },
  });
  if (!appt) return new Response("Não encontrado", { status: 404 });

  return new Response(buildIcs(appointmentCalendarEvent(appt)), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="agendamento-${appt.id}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
