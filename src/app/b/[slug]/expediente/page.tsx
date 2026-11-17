import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { fmtDayShort, fmtTime } from "@/lib/format";
import { todayIn } from "@/lib/scheduling/time";
import { ActionForm } from "@/components/forms/ActionForm";
import { WeekHoursEditor } from "@/components/schedule/WeekHoursEditor";
import { createBlockAction, deleteBlockAction, saveScheduleAction, saveShopHoursAction } from "./actions";

export const metadata: Metadata = { title: "Expediente" };


export default async function SchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ prof?: string }>;
}) {
  const { slug } = await params;
  const { prof } = await searchParams;
  const t = await requireTenant(slug);

  const canAll = t.can("schedule.manage");
  const canOwn = !!t.membership && t.can("agenda.view");
  if (!canAll && !canOwn) notFound();

  const members = canAll
    ? await db.membership.findMany({
        where: { barbershopId: t.barbershopId, status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        select: { id: true, displayName: true, user: { select: { name: true } } },
      })
    : [];

  // Sem schedule.manage, a pessoa só vê o próprio expediente, qualquer que seja o ?prof.
  const targetId = canAll ? (members.find((m) => m.id === prof)?.id ?? t.membership?.id ?? members[0]?.id) : t.membership!.id;
  const tz = t.shop.timezone;

  const [schedule, blocks, hours] = await Promise.all([
    targetId ? db.workSchedule.findMany({ where: { membershipId: targetId } }) : Promise.resolve([]),
    db.timeBlock.findMany({
      where: {
        barbershopId: t.barbershopId,
        endsAt: { gt: new Date() },
        OR: [{ membershipId: null }, ...(targetId ? [{ membershipId: targetId }] : [])],
      },
      orderBy: { startsAt: "asc" },
      take: 50,
    }),
    // Também serve de referência para o botão "usar horário da barbearia" na escala.
    db.businessHours.findMany({ where: { barbershopId: t.barbershopId } }),
  ]);
  const shopHoursRef = hours;

  const byDay = new Map<number, { startsAt: string; endsAt: string }[]>();
  for (const s of [...schedule].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    byDay.set(s.weekday, [...(byDay.get(s.weekday) ?? []), s]);
  }
  const hoursByDay = new Map(hours.map((h) => [h.weekday, h]));
  const today = todayIn(tz);

  return (
    <>
      <h1 className="font-display text-4xl font-bold">Expediente</h1>
      <p className="mt-2 max-w-xl text-neutral-400">
        O cliente só vê horários dentro do expediente, fora dos bloqueios e dentro do horário da barbearia.
      </p>

      {canAll && members.length > 1 && (
        <nav aria-label="Profissional" className="mt-6 flex flex-wrap gap-2">
          {members.map((m) => (
            <Link
              key={m.id}
              href={`/b/${slug}/expediente?prof=${m.id}`}
              aria-current={m.id === targetId ? "page" : undefined}
              className={m.id === targetId ? "btn-primary" : "btn-ghost"}
            >
              {m.displayName ?? m.user.name}
            </Link>
          ))}
        </nav>
      )}

      {targetId && (
        <section className="mt-8 rounded-lg border border-ink-600 bg-ink-800 p-6">
          <h2 className="text-xl font-semibold">Escala da semana</h2>
          <p className="mt-1 text-sm text-neutral-400">
            Marque os dias de trabalho e escolha um horário pronto, ou ajuste um dia e copie para os outros. A “volta”
            separa o almoço (deixe em branco se for corrido). Dia desmarcado é folga.
          </p>
          <ActionForm key={targetId} action={saveScheduleAction} submitLabel="Salvar expediente" className="mt-5 grid gap-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="membershipId" value={targetId} />
            <WeekHoursEditor
              mode="schedule"
              initial={Object.fromEntries([...byDay].map(([d, rs]) => [d, rs.map((r) => ({ start: r.startsAt, end: r.endsAt }))]))}
              reference={Object.fromEntries(shopHoursRef.map((h) => [h.weekday, { start: h.opensAt, end: h.closesAt }]))}
            />
          </ActionForm>
        </section>
      )}

      <section className="mt-8 grid gap-8 lg:grid-cols-2">
        <div className="rounded-lg border border-ink-600 bg-ink-800 p-6">
          <h2 className="text-xl font-semibold">Novo bloqueio</h2>
          <p className="mt-1 text-sm text-neutral-400">Deixe os horários em branco para bloquear dias inteiros.</p>
          <ActionForm action={createBlockAction} submitLabel="Bloquear" className="mt-5 grid gap-4">
            <input type="hidden" name="slug" value={slug} />
            {canAll ? (
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Para quem
                <select name="scope" defaultValue={targetId} className="field">
                  {targetId && (
                    <option value={targetId}>
                      {members.find((m) => m.id === targetId)?.user.name ?? "Este profissional"}
                    </option>
                  )}
                  <option value="shop">A barbearia inteira (feriado, evento, fechamento)</option>
                </select>
              </label>
            ) : (
              <input type="hidden" name="scope" value={targetId} />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm text-neutral-300">
                De
                <input type="date" name="startDate" min={today} defaultValue={today} required className="field" />
              </label>
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Até
                <input type="date" name="endDate" min={today} className="field" />
              </label>
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Hora inicial
                <input type="time" name="startTime" className="field" />
              </label>
              <label className="grid gap-1.5 text-sm text-neutral-300">
                Hora final
                <input type="time" name="endTime" className="field" />
              </label>
            </div>
            <label className="grid gap-1.5 text-sm text-neutral-300">
              Motivo (opcional)
              <input name="reason" maxLength={120} placeholder="Férias, consulta médica…" className="field" />
            </label>
          </ActionForm>
        </div>

        <div>
          <h2 className="text-xl font-semibold">Próximos bloqueios</h2>
          {blocks.length === 0 ? (
            <p className="mt-3 text-neutral-400">Nenhum bloqueio marcado.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {blocks.map((b) => {
                const canDelete = b.membershipId === null ? canAll : true;
                return (
                  <li key={b.id} className="flex items-center justify-between gap-3 rounded-md border border-ink-600 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-[15px]">
                        {fmtDayShort(b.startsAt, tz)} {fmtTime(b.startsAt, tz)} até {fmtDayShort(b.endsAt, tz)} {fmtTime(b.endsAt, tz)}
                      </p>
                      <p className="truncate text-xs text-neutral-500">
                        {b.membershipId === null ? "Barbearia inteira" : "Profissional"}
                        {b.reason ? `: ${b.reason}` : ""}
                      </p>
                    </div>
                    {canDelete && (
                      <form action={deleteBlockAction}>
                        <input type="hidden" name="slug" value={slug} />
                        <input type="hidden" name="blockId" value={b.id} />
                        <button className="btn-ghost">Remover</button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {canAll && (
        <section className="mt-8 rounded-lg border border-ink-600 bg-ink-800 p-6">
          <h2 className="text-xl font-semibold">Horário da barbearia</h2>
          <p className="mt-1 max-w-xl text-sm text-neutral-400">
            Limita o expediente de todos. Dia em branco é fechado. Se nenhum dia for preenchido, vale só o expediente de
            cada profissional.
          </p>
          <ActionForm action={saveShopHoursAction} submitLabel="Salvar horário" className="mt-5 grid gap-4">
            <input type="hidden" name="slug" value={slug} />
            <WeekHoursEditor
              mode="hours"
              initial={Object.fromEntries([...hoursByDay].map(([d, h]) => [d, [{ start: h.opensAt, end: h.closesAt }]]))}
            />
            <label className="mt-2 grid gap-1.5 text-sm text-neutral-300 sm:max-w-xs">
              Cliente pode cancelar até quantas horas antes
              <input
                type="number"
                name="cancelNoticeHours"
                min={0}
                max={168}
                defaultValue={Math.round(t.shop.cancelMinNoticeMinutes / 60)}
                className="field"
              />
            </label>
          </ActionForm>
        </section>
      )}
    </>
  );
}
