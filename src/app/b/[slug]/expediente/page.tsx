import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { WEEKDAYS, fmtDayShort, fmtTime } from "@/lib/format";
import { todayIn } from "@/lib/scheduling/time";
import { ActionForm } from "@/components/forms/ActionForm";
import { createBlockAction, deleteBlockAction, saveScheduleAction, saveShopHoursAction } from "./actions";

export const metadata: Metadata = { title: "Expediente" };

// Semana começando na segunda, como o barbeiro pensa a escala.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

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
    canAll ? db.businessHours.findMany({ where: { barbershopId: t.barbershopId } }) : Promise.resolve([]),
  ]);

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
            Use a segunda faixa para separar o almoço. Dia sem horário é folga.
          </p>
          <ActionForm action={saveScheduleAction} submitLabel="Salvar expediente" className="mt-5 grid gap-4">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="membershipId" value={targetId} />
            {DAY_ORDER.map((d) => {
              const ranges = byDay.get(d) ?? [];
              return (
                <fieldset key={d} className="grid items-center gap-2 sm:grid-cols-[110px_1fr_1fr]">
                  <legend className="sr-only">{WEEKDAYS[d]}</legend>
                  <span aria-hidden className="text-[15px] font-semibold">{WEEKDAYS[d]}</span>
                  {[0, 1].map((i) => (
                    <span key={i} className="flex items-center gap-2">
                      <input type="time" name={`s-${d}-${i}`} defaultValue={ranges[i]?.startsAt} aria-label={`${WEEKDAYS[d]}, faixa ${i + 1}, início`} className="field" />
                      <span className="text-neutral-500">até</span>
                      <input type="time" name={`e-${d}-${i}`} defaultValue={ranges[i]?.endsAt} aria-label={`${WEEKDAYS[d]}, faixa ${i + 1}, fim`} className="field" />
                    </span>
                  ))}
                </fieldset>
              );
            })}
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
            {DAY_ORDER.map((d) => (
              <fieldset key={d} className="grid items-center gap-2 sm:grid-cols-[110px_1fr]">
                <legend className="sr-only">{WEEKDAYS[d]}</legend>
                <span aria-hidden className="text-[15px] font-semibold">{WEEKDAYS[d]}</span>
                <span className="flex items-center gap-2 sm:max-w-sm">
                  <input type="time" name={`o-${d}`} defaultValue={hoursByDay.get(d)?.opensAt} aria-label={`${WEEKDAYS[d]}, abre`} className="field" />
                  <span className="text-neutral-500">até</span>
                  <input type="time" name={`c-${d}`} defaultValue={hoursByDay.get(d)?.closesAt} aria-label={`${WEEKDAYS[d]}, fecha`} className="field" />
                </span>
              </fieldset>
            ))}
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
