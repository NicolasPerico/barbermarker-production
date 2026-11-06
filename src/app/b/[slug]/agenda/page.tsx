import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { STATUS_ACTION, STATUS_LABEL, fmtDateLong, fmtTime } from "@/lib/format";
import { addDays, hmToMin, isValidDate, localDateOf, todayIn, weekdayOf, zonedToUtc } from "@/lib/scheduling/time";
import { nextStatuses, type Status } from "@/lib/scheduling/status";
import { whatsappLink } from "@/lib/integrations";
import { statusErrorMessage } from "@/server/appointments";
import { Icon, type IconName } from "@/components/ui/Icon";
import { AgendaEvent, KanbanBoard, NowLine, RememberView, type KanbanCard, type KanbanColumn } from "@/components/agenda/AgendaClient";
import { appointmentStatusAction } from "./actions";

export const metadata: Metadata = { title: "Agenda" };

const STATUS_TONE: Record<Status, string> = {
  PENDING: "bg-ink-600 text-neutral-200",
  CONFIRMED: "bg-brass/15 text-brass-300",
  IN_PROGRESS: "bg-sky-500/15 text-sky-300",
  COMPLETED: "bg-emerald-500/15 text-emerald-300",
  CANCELED: "bg-red-500/15 text-red-300",
  NO_SHOW: "bg-red-500/15 text-red-300",
};
// Bloco do calendário: barra lateral colorida pelo status.
const EVENT_TONE: Record<Status, string> = {
  PENDING: "border-l-neutral-400 bg-ink-700/90",
  CONFIRMED: "border-l-brass bg-[#2a2416]",
  IN_PROGRESS: "border-l-sky-400 bg-[#13232f]",
  COMPLETED: "border-l-emerald-400 bg-[#12261f]",
  CANCELED: "border-l-red-400 bg-ink-800/80 opacity-60 line-through",
  NO_SHOW: "border-l-red-400 bg-ink-800/80 opacity-60",
};

const VIEWS: { key: View; label: string; icon: IconName }[] = [
  { key: "lista", label: "Lista", icon: "list" },
  { key: "dia", label: "Dia", icon: "columns" },
  { key: "semana", label: "Semana", icon: "calendar" },
  { key: "mes", label: "Mês", icon: "grid" },
  { key: "kanban", label: "Kanban", icon: "kanban" },
];
type View = "lista" | "dia" | "semana" | "mes" | "kanban";
const isView = (v: unknown): v is View => typeof v === "string" && VIEWS.some((x) => x.key === v);

const KANBAN: KanbanColumn[] = [
  { key: "pending", label: "Pendente", dropTo: "PENDING", statuses: ["PENDING"], tone: "bg-neutral-400" },
  { key: "confirmed", label: "Confirmado", dropTo: "CONFIRMED", statuses: ["CONFIRMED"], tone: "bg-brass" },
  { key: "progress", label: "Em atendimento", dropTo: "IN_PROGRESS", statuses: ["IN_PROGRESS"], tone: "bg-sky-400" },
  { key: "done", label: "Concluído", dropTo: "COMPLETED", statuses: ["COMPLETED"], tone: "bg-emerald-400" },
  { key: "canceled", label: "Cancelado / faltou", dropTo: "CANCELED", statuses: ["CANCELED", "NO_SHOW"], tone: "bg-red-400" },
];

const PX_PER_MIN = 1.1;
const WD_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}
function addMonths(date: string, n: number) {
  const d = new Date(`${monthStart(date)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

export default async function AgendaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ data?: string; vista?: string; prof?: string; erro?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug, "agenda.view");
  const tz = t.shop.timezone;
  const now = new Date();

  const viewAll = t.can("appointments.manage");
  if (!viewAll && !t.membership) notFound();

  const saved = (await cookies()).get("bm_agenda_view")?.value;
  const view: View = isView(sp.vista) ? sp.vista : isView(saved) ? saved : "lista";

  const [members, shopHours] = await Promise.all([
    viewAll
      ? db.membership.findMany({
          where: { barbershopId: t.barbershopId, status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
          select: { id: true, displayName: true, user: { select: { name: true } } },
        })
      : Promise.resolve([]),
    db.businessHours.findMany({ where: { barbershopId: t.barbershopId }, select: { opensAt: true, closesAt: true } }),
  ]);
  // Sem "appointments.manage", o filtro é sempre o próprio profissional, qualquer que seja o ?prof.
  const prof = viewAll ? members.find((m) => m.id === sp.prof)?.id : t.membership!.id;
  const nameOf = (m: { displayName: string | null; user: { name: string } }) => m.displayName ?? m.user.name;

  const today = todayIn(tz);
  const date = isValidDate(sp.data) ? sp.data : today;

  // Intervalo consultado conforme a visão.
  let rangeStart = date;
  let days = 1;
  if (view === "semana") days = 7;
  if (view === "mes") {
    const first = monthStart(date);
    rangeStart = addDays(first, -((weekdayOf(first) + 6) % 7)); // começa na segunda
    const last = addDays(addMonths(date, 1), -1);
    days = Math.ceil((((new Date(`${last}T12:00:00Z`).getTime() - new Date(`${rangeStart}T12:00:00Z`).getTime()) / 86_400_000 + 1) / 7)) * 7;
  }
  const from = zonedToUtc(rangeStart, "00:00", tz);
  const to = zonedToUtc(addDays(rangeStart, days), "00:00", tz);

  const appointments = await db.appointment.findMany({
    where: { barbershopId: t.barbershopId, startsAt: { gte: from, lt: to }, ...(prof && { professionalId: prof }) },
    orderBy: { startsAt: "asc" },
    take: view === "mes" ? 3000 : 600,
    include: {
      client: { select: { name: true, phone: true } },
      service: { select: { name: true } },
      professional: { select: { id: true, displayName: true, user: { select: { name: true } } } },
      sale: { select: { id: true } },
    },
  });
  type Appt = (typeof appointments)[number];
  const canSell = t.can("sales.create");
  const canSellForAnyone = t.can("sales.finalize");

  const link = (p: { data?: string; vista?: View; prof?: string | null }) => {
    const u = new URLSearchParams();
    u.set("data", p.data ?? date);
    u.set("vista", p.vista ?? view);
    const pr = p.prof === null ? undefined : (p.prof ?? (viewAll ? prof : undefined));
    if (pr) u.set("prof", pr);
    return `/b/${slug}/agenda?${u.toString()}`;
  };
  const self = link({});
  const erro = statusErrorMessage(sp.erro);
  const isActive = (a: Appt) => a.status !== "CANCELED" && a.status !== "NO_SHOW";
  const active = appointments.filter(isActive).length;
  const step = view === "semana" ? 7 : 1;
  const prev = view === "mes" ? addMonths(date, -1) : addDays(date, -step);
  const next = view === "mes" ? addMonths(date, 1) : addDays(date, step);

  const wa = (a: Appt) =>
    a.client.phone
      ? whatsappLink(
          a.client.phone,
          `Olá, ${a.client.name.split(" ")[0]}! Aqui é da ${t.shop.name}, sobre o seu horário de ${a.service.name} ${fmtDateLong(localDateOf(a.startsAt, tz))} às ${fmtTime(a.startsAt, tz)}.`,
        )
      : null;

  /** Detalhes + ações de um agendamento (na lista aparece direto; no calendário, numa janela). */
  const Details = ({ a, compact = false }: { a: Appt; compact?: boolean }) => {
    const options = nextStatuses(a.status, a.startsAt, now);
    const done = !isActive(a);
    const w = !done ? wa(a) : null;
    return (
      <div className={compact ? "" : "min-w-0"}>
        {compact && (
          <p className="font-display text-3xl font-bold tabular-nums">
            {fmtTime(a.startsAt, tz)} <span className="text-lg font-normal text-neutral-500">– {fmtTime(a.endsAt, tz)}</span>
          </p>
        )}
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          {a.client.name}
          {w && (
            <a href={w} target="_blank" rel="noopener noreferrer" aria-label={`Conversar com ${a.client.name} no WhatsApp`} title="WhatsApp" className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300 transition-colors hover:bg-emerald-500 hover:text-ink">
              <Icon name="whatsapp" size={16} />
            </a>
          )}
          {a.client.phone && (
            <a href={`tel:${a.client.phone.replace(/[^\d+]/g, "")}`} aria-label={`Ligar para ${a.client.name}`} title={a.client.phone} className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink-700 text-neutral-300 transition-colors hover:bg-ink-600">
              <Icon name="phone" size={14} />
            </a>
          )}
        </p>
        <p className="text-[15px] text-neutral-300">
          {a.service.name} · {a.durationSnapshot} min
          {(compact || (viewAll && !prof)) && ` · ${nameOf(a.professional)}`}
        </p>
        {a.notes && <p className="mt-1 text-sm italic text-neutral-400">“{a.notes}”</p>}
        <span className={`mt-2 inline-block rounded-full px-2.5 py-0.5 text-xs ${STATUS_TONE[a.status]}`}>{STATUS_LABEL[a.status]}</span>
        <div className="mt-3 flex flex-wrap gap-2">
          {a.status === "COMPLETED" && canSell && (canSellForAnyone || a.professionalId === t.membership?.id) &&
            (a.sale ? (
              <Link href={`/b/${slug}/vendas/${a.sale.id}`} className="btn-ghost">Ver venda</Link>
            ) : (
              <Link href={`/b/${slug}/vendas/nova?agendamento=${a.id}`} className="btn-primary">Registrar venda</Link>
            ))}
          {options.map((to) => (
            <form key={to} action={appointmentStatusAction}>
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="appointmentId" value={a.id} />
              <input type="hidden" name="to" value={to} />
              <input type="hidden" name="back" value={self} />
              <button className={to === "CANCELED" || to === "NO_SHOW" ? "btn-ghost border-red-500/50 text-red-300 hover:border-red-400 hover:text-red-200" : "btn-ghost"}>
                {STATUS_ACTION[to]}
              </button>
            </form>
          ))}
        </div>
      </div>
    );
  };

  // ───── Eixo de horas do calendário ─────
  const minuteOf = (d: Date) => hmToMin(fmtTime(d, tz));
  let startMin = shopHours.length ? Math.min(...shopHours.map((h) => hmToMin(h.opensAt))) : 8 * 60;
  let endMin = shopHours.length ? Math.max(...shopHours.map((h) => hmToMin(h.closesAt))) : 20 * 60;
  for (const a of appointments) {
    startMin = Math.min(startMin, minuteOf(a.startsAt));
    endMin = Math.max(endMin, Math.min(24 * 60, minuteOf(a.startsAt) + a.durationSnapshot));
  }
  startMin = Math.floor(startMin / 60) * 60;
  endMin = Math.ceil(endMin / 60) * 60;
  const hoursAxis = Array.from({ length: (endMin - startMin) / 60 }, (_, i) => startMin / 60 + i);
  const gridHeight = (endMin - startMin) * PX_PER_MIN;

  const TimeGrid = ({ columns }: { columns: { key: string; label: React.ReactNode; isToday?: boolean; list: Appt[] }[] }) => (
    <div className="bm-scroll overflow-x-auto rounded-2xl border border-ink-700 bg-ink-900/60">
      <div className="min-w-fit" style={{ display: "grid", gridTemplateColumns: `56px repeat(${columns.length}, minmax(150px, 1fr))` }}>
        <div className="sticky left-0 z-10 border-b border-ink-700 bg-ink-900" />
        {columns.map((c) => (
          <div key={c.key} className={`border-b border-l border-ink-700 px-3 py-2.5 text-sm font-semibold ${c.isToday ? "text-brass-300" : ""}`}>
            {c.label}
          </div>
        ))}
        <div className="sticky left-0 z-10 bg-ink-900" style={{ height: gridHeight }}>
          {hoursAxis.map((h) => (
            <span key={h} className="absolute -translate-y-2 pl-2 text-[11px] tabular-nums text-neutral-500" style={{ top: (h * 60 - startMin) * PX_PER_MIN }}>
              {String(h).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {columns.map((c) => (
          <div key={c.key} className="relative border-l border-ink-700" style={{ height: gridHeight }}>
            {hoursAxis.map((h) => (
              <div key={h} aria-hidden className="absolute inset-x-0 border-t border-ink-600/70" style={{ top: (h * 60 - startMin) * PX_PER_MIN }}>
                <div className="absolute inset-x-0 border-t border-dashed border-ink-700/60" style={{ top: 30 * PX_PER_MIN }} />
              </div>
            ))}
            {c.isToday && <NowLine startMin={startMin} pxPerMin={PX_PER_MIN} nowMin={minuteOf(now)} />}
            {c.list.map((a) => {
              const top = (minuteOf(a.startsAt) - startMin) * PX_PER_MIN;
              const height = Math.max(26, a.durationSnapshot * PX_PER_MIN - 2);
              return (
                <AgendaEvent
                  key={a.id}
                  style={{ top, height }}
                  title={`${fmtTime(a.startsAt, tz)} ${a.client.name} · ${a.service.name}`}
                  className={`absolute inset-x-1 z-10 overflow-hidden rounded-lg border border-ink-600 border-l-4 px-2 py-1 text-left text-xs shadow-md transition-all hover:z-30 hover:scale-[1.02] hover:shadow-xl ${EVENT_TONE[a.status]}`}
                  details={<Details a={a} compact />}
                >
                  <span className="block font-semibold tabular-nums">
                    {fmtTime(a.startsAt, tz)} · {a.client.name}
                  </span>
                  {height > 40 && <span className="block truncate text-neutral-400">{a.service.name}</span>}
                </AgendaEvent>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );

  const dayList = (d: string) => appointments.filter((a) => localDateOf(a.startsAt, tz) === d);

  let body: React.ReactNode;
  if (view === "dia") {
    const list = dayList(date);
    const cols =
      viewAll && !prof && members.length > 1
        ? members.map((m) => ({ key: m.id, label: nameOf(m), isToday: date === today, list: list.filter((a) => a.professionalId === m.id) }))
        : [{ key: "all", label: <span className="inline-block first-letter:uppercase">{fmtDateLong(date)}</span>, isToday: date === today, list }];
    body = <TimeGrid columns={cols} />;
  } else if (view === "semana") {
    body = (
      <TimeGrid
        columns={Array.from({ length: 7 }, (_, i) => {
          const d = addDays(date, i);
          const dt = new Date(`${d}T12:00:00Z`);
          return {
            key: d,
            isToday: d === today,
            label: (
              <Link href={link({ data: d, vista: "dia" })} className="hover:underline">
                {WD_SHORT[dt.getUTCDay()]} {dt.getUTCDate()}/{dt.getUTCMonth() + 1}
              </Link>
            ),
            list: dayList(d),
          };
        })}
      />
    );
  } else if (view === "mes") {
    const month = date.slice(0, 7);
    body = (
      <div className="overflow-hidden rounded-2xl border border-ink-700">
        <div className="grid grid-cols-7 bg-ink-900 text-center text-xs uppercase tracking-wider text-neutral-500">
          {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
            <div key={d} className="py-2">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {Array.from({ length: days }, (_, i) => {
            const d = addDays(rangeStart, i);
            const list = dayList(d).filter(isActive);
            const inMonth = d.startsWith(month);
            return (
              <Link
                key={d}
                href={link({ data: d, vista: "dia" })}
                className={`group min-h-[96px] border-l border-t border-ink-700 p-2 transition-colors hover:bg-ink-800 ${inMonth ? "" : "bg-ink-900/60 text-neutral-600"}`}
              >
                <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-sm ${d === today ? "bg-brass font-bold text-ink" : ""}`}>
                  {Number(d.slice(8))}
                </span>
                {list.length > 0 && (
                  <>
                    <span className="ml-1 rounded-full bg-brass/15 px-1.5 text-[11px] font-semibold text-brass-300">{list.length}</span>
                    <ul className="mt-1 hidden gap-0.5 text-[11px] text-neutral-400 sm:grid">
                      {list.slice(0, 3).map((a) => (
                        <li key={a.id} className="truncate">
                          <span className="tabular-nums text-neutral-300">{fmtTime(a.startsAt, tz)}</span> {a.client.name.split(" ")[0]}
                        </li>
                      ))}
                      {list.length > 3 && <li className="text-neutral-500">+{list.length - 3}</li>}
                    </ul>
                  </>
                )}
              </Link>
            );
          })}
        </div>
      </div>
    );
  } else if (view === "kanban") {
    const cards: KanbanCard[] = dayList(date).map((a) => ({
      id: a.id,
      time: fmtTime(a.startsAt, tz),
      end: fmtTime(a.endsAt, tz),
      client: a.client.name,
      service: a.service.name,
      pro: viewAll && !prof ? nameOf(a.professional) : null,
      status: a.status,
      notes: a.notes,
      whatsapp: isActive(a) ? wa(a) : null,
      next: nextStatuses(a.status, a.startsAt, now).map((to) => ({ to, label: STATUS_ACTION[to], danger: to === "CANCELED" || to === "NO_SHOW" })),
    }));
    body = <KanbanBoard columns={KANBAN} cards={cards} slug={slug} back={self} action={appointmentStatusAction} />;
  } else {
    const list = dayList(date);
    body =
      list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-ink-600 px-5 py-12 text-center text-neutral-500">
          <Icon name="calendar" size={32} className="text-ink-600" />
          Nenhum agendamento neste dia.
        </div>
      ) : (
        <ol className="grid gap-2">
          {list.map((a, i) => (
            <li
              key={a.id}
              style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
              className={`bm-fade-up grid gap-3 rounded-xl border border-ink-600 border-l-4 bg-ink-800 px-5 py-4 sm:grid-cols-[88px_1fr] sm:items-start ${EVENT_TONE[a.status].split(" ")[0]} ${isActive(a) ? "" : "opacity-60"}`}
            >
              <p className="font-display text-2xl font-bold tabular-nums">
                {fmtTime(a.startsAt, tz)}
                <span className="block font-sans text-xs font-normal text-neutral-500">até {fmtTime(a.endsAt, tz)}</span>
              </p>
              <Details a={a} />
            </li>
          ))}
        </ol>
      );
  }

  const title =
    view === "mes"
      ? new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" })
      : view === "semana"
        ? `${fmtDateLong(date)} e os 6 dias seguintes`
        : fmtDateLong(date);

  return (
    <>
      <RememberView view={view} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Agenda</h1>
          <p className="mt-1 text-neutral-400 first-letter:uppercase">
            {title} · {active} atendimento{active === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Visão" className="flex rounded-full border border-ink-600 bg-ink-900 p-1">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={link({ vista: v.key })}
                aria-current={v.key === view ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-all ${v.key === view ? "bg-brass text-ink shadow" : "text-neutral-400 hover:text-bone"}`}
              >
                <Icon name={v.icon} size={15} />
                <span className="hidden md:inline">{v.label}</span>
              </Link>
            ))}
          </nav>
          <nav aria-label="Período" className="flex items-center gap-1">
            <Link href={link({ data: prev })} className="rounded-full border border-ink-600 p-2 transition-colors hover:border-brass" aria-label="Anterior">
              <Icon name="chevronLeft" size={18} />
            </Link>
            <Link href={link({ data: today })} className="btn-ghost rounded-full">Hoje</Link>
            <Link href={link({ data: next })} className="rounded-full border border-ink-600 p-2 transition-colors hover:border-brass" aria-label="Próximo">
              <Icon name="chevronRight" size={18} />
            </Link>
          </nav>
        </div>
      </div>

      {viewAll && members.length > 1 && (
        <nav aria-label="Profissional" className="mt-6 flex flex-wrap gap-2">
          <Link href={link({ prof: null })} aria-current={!prof ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-sm transition-colors ${!prof ? "bg-bone text-ink" : "border border-ink-600 text-neutral-300 hover:border-brass"}`}>
            Todos
          </Link>
          {members.map((m) => (
            <Link key={m.id} href={link({ prof: m.id })} aria-current={m.id === prof ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-sm transition-colors ${m.id === prof ? "bg-bone text-ink" : "border border-ink-600 text-neutral-300 hover:border-brass"}`}>
              {nameOf(m)}
            </Link>
          ))}
        </nav>
      )}

      {erro && (
        <p role="alert" className="mt-6 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {erro}
        </p>
      )}

      <div className="mt-6">{body}</div>
    </>
  );
}
