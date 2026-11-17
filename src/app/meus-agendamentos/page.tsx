import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { formatBRL } from "@/lib/money";
import { STATUS_LABEL, fmtDayShort, fmtTime } from "@/lib/format";
import { canClientCancel } from "@/lib/scheduling/status";
import { statusErrorMessage } from "@/server/appointments";
import { appointmentCalendarEvent } from "@/server/calendar";
import { googleCalendarUrl } from "@/lib/integrations";
import { ClientShell } from "@/components/layout/ClientShell";
import { PendingInvites } from "@/components/invites/PendingInvites";
import { cancelMyAppointmentAction } from "./actions";

export const metadata: Metadata = { title: "Meus agendamentos" };

export default async function MyAppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ novo?: string; cancelado?: string; erro?: string; convite?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/meus-agendamentos");
  const sp = await searchParams;
  const now = new Date();

  const include = {
    barbershop: {
      select: { name: true, slug: true, timezone: true, cancelMinNoticeMinutes: true, addressLine: true, city: true, state: true },
    },
    service: { select: { name: true } },
    professional: { select: { displayName: true, user: { select: { name: true } } } },
  } as const;

  const [upcoming, past] = await Promise.all([
    db.appointment.findMany({
      where: { clientId: user.id, startsAt: { gte: now }, status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] } },
      orderBy: { startsAt: "asc" },
      take: 50,
      include,
    }),
    db.appointment.findMany({
      where: {
        clientId: user.id,
        OR: [{ startsAt: { lt: now } }, { status: { in: ["COMPLETED", "CANCELED", "NO_SHOW"] } }],
      },
      orderBy: { startsAt: "desc" },
      take: 30,
      include,
    }),
  ]);
  const pastOnly = past.filter((p) => !upcoming.some((u) => u.id === p.id));
  const erro = statusErrorMessage(sp.erro);

  return (
    <ClientShell>
      <h1 className="font-display text-4xl font-bold">Meus agendamentos</h1>
      <PendingInvites user={user} back="/meus-agendamentos" error={sp.convite} />

      {sp.novo && (
        <p role="status" className="mt-6 rounded-md border border-brass/40 bg-brass/10 px-3.5 py-2.5 text-sm text-brass-300">
          Agendamento confirmado. Ele aparece logo abaixo.
        </p>
      )}
      {sp.cancelado && (
        <p role="status" className="mt-6 rounded-md border border-brass/40 bg-brass/10 px-3.5 py-2.5 text-sm text-brass-300">
          Agendamento cancelado e horário liberado.
        </p>
      )}
      {erro && (
        <p role="alert" className="mt-6 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {erro}
        </p>
      )}

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Próximos</h2>
        {upcoming.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-ink-600 p-6">
            <p className="text-neutral-300">Você não tem horários marcados.</p>
            <Link href="/barbearias" className="btn-primary mt-4">Agendar um horário</Link>
          </div>
        ) : (
          <ul className="mt-3 grid gap-3">
            {upcoming.map((a) => {
              const tz = a.barbershop.timezone;
              const cancellable = canClientCancel(a, a.barbershop.cancelMinNoticeMinutes, now);
              const hours = Math.round(a.barbershop.cancelMinNoticeMinutes / 60);
              return (
                <li
                  key={a.id}
                  className={`rounded-lg border bg-ink-800 px-5 py-4 ${a.id === sp.novo ? "border-brass" : "border-ink-600"}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display text-2xl font-bold tabular-nums">
                        {fmtDayShort(a.startsAt, tz)}, {fmtTime(a.startsAt, tz)}
                      </p>
                      <p className="mt-0.5 text-[15px]">
                        {a.service.name} com {a.professional.displayName ?? a.professional.user.name}
                      </p>
                      <p className="text-sm text-neutral-400">
                        {a.barbershop.name} · {formatBRL(a.priceCentsSnapshot)}
                      </p>
                      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        <a href={`/meus-agendamentos/${a.id}/calendario`} className="text-brass-300 underline underline-offset-4">
                          Baixar para o calendário (.ics)
                        </a>
                        <a
                          href={googleCalendarUrl(appointmentCalendarEvent(a))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-brass-300 underline underline-offset-4"
                        >
                          Google Agenda
                        </a>
                      </p>
                    </div>
                    {cancellable ? (
                      <form action={cancelMyAppointmentAction}>
                        <input type="hidden" name="appointmentId" value={a.id} />
                        <button className="btn-ghost border-red-500/50 text-red-300 hover:border-red-400 hover:text-red-200">
                          Cancelar
                        </button>
                      </form>
                    ) : (
                      <p className="max-w-[14rem] text-right text-xs text-neutral-500">
                        {hours > 0 ? `Cancelamento pelo app até ${hours}h antes.` : "Não pode mais ser cancelado pelo app."} Fale com a barbearia.
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {pastOnly.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-semibold">Histórico</h2>
          <ul className="mt-3 grid gap-2">
            {pastOnly.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-ink-700 px-4 py-3">
                <span className="text-[15px]">
                  {fmtDayShort(a.startsAt, a.barbershop.timezone)} · {a.service.name} · {a.barbershop.name}
                </span>
                <span className="text-sm text-neutral-400">{STATUS_LABEL[a.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </ClientShell>
  );
}
