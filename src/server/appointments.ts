import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { fmtDayShort, fmtTime } from "@/lib/format";
import { HM_RE, zonedToUtc } from "@/lib/scheduling/time";
import { canClientCancel, canTransition, type Status } from "@/lib/scheduling/status";
import { availableSlots, isBookableDate } from "./availability";
import { kickEmailQueue } from "./email-outbox";
import { notifyUsers } from "./notify";
import { assertAppointmentSlot, PlanLimitError, shopWritable } from "./billing";

export const STATUS_ERRORS = {
  notfound: "Agendamento não encontrado.",
  transition: "Essa mudança de situação não é permitida.",
  stale: "Este agendamento mudou enquanto você olhava. A página foi atualizada.",
  notice: "O prazo para cancelar pelo app já passou. Fale com a barbearia.",
} as const;
export type StatusError = keyof typeof STATUS_ERRORS;

export function statusErrorMessage(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(STATUS_ERRORS, code) ? STATUS_ERRORS[code as StatusError] : null;
}

type Result = { ok: true } | { ok: false; code: StatusError };

class SlotTaken extends Error {}

/** Erros de reserva por código: a tela só exibe textos desta lista, nunca texto vindo da URL. */
export const BOOK_ERRORS = {
  time: "Horário inválido.",
  shop: "Esta barbearia não está aceitando agendamentos.",
  date: "Escolha uma data dentro dos próximos 60 dias.",
  unavailable: "Serviço ou profissional indisponível.",
  self: "Você não pode agendar um horário com você mesmo.",
  taken: "Esse horário acabou de ser ocupado. Escolha outro.",
  rate: "Muitas tentativas seguidas. Aguarde alguns minutos.",
  limit: "Esta barbearia não tem mais horários disponíveis pelo app neste mês. Fale direto com ela.",
} as const;
export type BookError = keyof typeof BOOK_ERRORS;

export function bookErrorMessage(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(BOOK_ERRORS, code) ? BOOK_ERRORS[code as BookError] : null;
}

/** A exclusion constraint do banco (appointment_no_overlap) é a última barreira contra horário duplo. */
function isOverlapViolation(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.includes("appointment_no_overlap") || msg.includes("23P01");
}

const MY_APPOINTMENTS = { label: "Ver meus agendamentos", path: "/meus-agendamentos" };

// ───────────── Criar ─────────────

/** Máximo de serviços marcados de uma vez (ex.: corte + barba + sobrancelha). */
export const MAX_SERVICES_PER_BOOKING = 5;

/**
 * Cria o agendamento. Com vários serviços, eles são marcados em sequência com o mesmo profissional
 * (um atendimento por serviço, um logo após o outro), e o horário precisa caber a duração somada.
 */
export async function createAppointment(i: {
  barbershopId: string;
  clientId: string;
  serviceIds: string[];
  membershipId: string;
  date: string;
  time: string;
  /** Observação do cliente para o profissional. */
  notes?: string | null;
  now?: Date;
}): Promise<{ ok: true; id: string } | { ok: false; code: BookError }> {
  const now = i.now ?? new Date();
  if (!HM_RE.test(i.time)) return { ok: false, code: "time" };

  const shop = await db.barbershop.findUnique({
    where: { id: i.barbershopId },
    select: { id: true, slug: true, name: true, timezone: true, status: true },
  });
  if (!shop || shop.status !== "ACTIVE") return { ok: false, code: "shop" };
  // Assinatura vencida ("somente consulta"): a barbearia não recebe agendamentos novos.
  if (!(await shopWritable(shop.id))) return { ok: false, code: "shop" };
  if (!isBookableDate(i.date, shop.timezone, now)) return { ok: false, code: "date" };

  const serviceIds = [...new Set(i.serviceIds.filter(Boolean))];
  if (serviceIds.length === 0 || serviceIds.length > MAX_SERVICES_PER_BOOKING) return { ok: false, code: "unavailable" };

  const [found, pro, client] = await Promise.all([
    db.service.findMany({ where: { id: { in: serviceIds }, barbershopId: shop.id, active: true } }),
    // O profissional precisa estar ativo NESTA barbearia e habilitado para TODOS os serviços escolhidos.
    db.membership.findFirst({
      where: { id: i.membershipId, barbershopId: shop.id, status: "ACTIVE" },
      select: { id: true, userId: true, displayName: true, user: { select: { name: true } }, services: { select: { serviceId: true } } },
    }),
    db.user.findUnique({ where: { id: i.clientId }, select: { name: true } }),
  ]);
  // Mantém a ordem escolhida pelo cliente.
  const services = serviceIds.map((id) => found.find((s) => s.id === id)).filter((s) => s !== undefined);
  if (services.length !== serviceIds.length || !pro || !client) return { ok: false, code: "unavailable" };
  if (!serviceIds.every((id) => pro.services.some((s) => s.serviceId === id))) return { ok: false, code: "unavailable" };
  if (pro.userId === i.clientId) return { ok: false, code: "self" };

  const totalMinutes = services.reduce((sum, s) => sum + s.durationMinutes, 0);
  const startsAt = zonedToUtc(i.date, i.time, shop.timezone);

  try {
    const created = await db.$transaction(async (tx) => {
      // Serializa reservas do mesmo profissional: a segunda requisição espera a primeira terminar
      // e então recalcula a disponibilidade já vendo o agendamento novo.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${pro.id}))`;

      const slots = await availableSlots(tx, {
        barbershopId: shop.id,
        timezone: shop.timezone,
        membershipId: pro.id,
        durationMin: totalMinutes,
        date: i.date,
        now,
      });
      if (!slots.some((s) => +s === +startsAt)) throw new SlotTaken();

      // Um atendimento por serviço, em sequência: a agenda, as vendas e os relatórios continuam por serviço.
      const ids: string[] = [];
      let cursor = startsAt;
      for (const service of services) {
        await assertAppointmentSlot(tx, shop.id, shop.timezone, cursor);
        const endsAt = new Date(+cursor + service.durationMinutes * 60_000);
        const appt = await tx.appointment.create({
          data: {
            barbershopId: shop.id,
            clientId: i.clientId,
            professionalId: pro.id,
            serviceId: service.id,
            startsAt: cursor,
            endsAt,
            status: "CONFIRMED",
            priceCentsSnapshot: service.priceCents,
            durationSnapshot: service.durationMinutes,
            notes: i.notes ?? null,
          },
        });
        await tx.appointmentHistory.create({
          data: {
            appointmentId: appt.id,
            toStatus: "CONFIRMED",
            actorId: i.clientId,
            note: services.length > 1 ? `Agendado pelo cliente (${services.length} serviços em sequência)` : "Agendado pelo cliente",
          },
        });
        ids.push(appt.id);
        cursor = endsAt;
      }
      const appt = { id: ids[0] };
      const service = { name: services.map((s) => s.name).join(" + ") };
      const when = `${fmtDayShort(startsAt, shop.timezone)} às ${fmtTime(startsAt, shop.timezone)}`;
      const proName = pro.displayName ?? pro.user.name;
      const emails = await notifyUsers(tx, [
        {
          userId: pro.userId,
          barbershopId: shop.id,
          event: "appointment.created",
          title: "Novo agendamento",
          body: `${client.name}: ${service.name}, ${when}.`,
          dedupeKey: `appt:${appt.id}:created`,
          email: { cta: { label: "Abrir agenda", path: `/b/${shop.slug}/agenda` } },
        },
        {
          userId: i.clientId,
          barbershopId: shop.id,
          event: "appointment.confirmed",
          title: "Agendamento confirmado",
          body: `${service.name} com ${proName} na ${shop.name}, ${when}.`,
          dedupeKey: `appt:${appt.id}:confirmed`,
          email: { cta: MY_APPOINTMENTS },
        },
      ]);
      return { id: appt.id, emails };
    });
    if (created.emails) kickEmailQueue();
    return { ok: true, id: created.id };
  } catch (e) {
    if (e instanceof SlotTaken || isOverlapViolation(e))
      return { ok: false, code: "taken" };
    if (e instanceof PlanLimitError) return { ok: false, code: "limit" };
    throw e;
  }
}

// ───────────── Mudar status ─────────────

type Loaded = Prisma.AppointmentGetPayload<{
  include: {
    barbershop: { select: { timezone: true; cancelMinNoticeMinutes: true; name: true; slug: true } };
    service: { select: { name: true } };
    professional: { select: { userId: true } };
  };
}>;

const loadInclude = {
  barbershop: { select: { timezone: true, cancelMinNoticeMinutes: true, name: true, slug: true } },
  service: { select: { name: true } },
  professional: { select: { userId: true } },
} as const;

/** Aplica a transição de forma atômica: só muda se o status ainda for o que foi lido (evita corrida). */
async function apply(appt: Loaded, to: Status, actorId: string, now: Date, note?: string): Promise<Result> {
  let emails = 0;
  const done = await db.$transaction(async (tx) => {
    const upd = await tx.appointment.updateMany({
      where: { id: appt.id, status: appt.status },
      data: { status: to, ...(to === "CANCELED" && { canceledAt: now, canceledById: actorId, cancelReason: note ?? null }) },
    });
    if (upd.count !== 1) return false;

    await tx.appointmentHistory.create({
      data: { appointmentId: appt.id, fromStatus: appt.status, toStatus: to, actorId, note: note ?? null },
    });

    if (to === "CANCELED") {
      const tz = appt.barbershop.timezone;
      const body = `${appt.service.name} na ${appt.barbershop.name}, ${fmtDayShort(appt.startsAt, tz)} às ${fmtTime(appt.startsAt, tz)}.`;
      // Todos os envolvidos são avisados, inclusive quem cancelou (fica como comprovante do cancelamento).
      const recipients = [appt.clientId, appt.professional.userId];
      emails = await notifyUsers(
        tx,
        [...new Set(recipients)].map((userId) => ({
          userId,
          barbershopId: appt.barbershopId,
          event: "appointment.canceled",
          title: userId === actorId ? "Você cancelou um agendamento" : "Agendamento cancelado",
          body,
          dedupeKey: `appt:${appt.id}:canceled`,
          email: {
            cta:
              userId === appt.clientId
                ? { label: "Marcar outro horário", path: `/barbearias/${appt.barbershop.slug}` }
                : { label: "Abrir agenda", path: `/b/${appt.barbershop.slug}/agenda` },
          },
        })),
      );
    }
    return true;
  });
  if (emails) kickEmailQueue();
  return done ? { ok: true } : { ok: false, code: "stale" };
}

/**
 * Equipe muda o status. onlyProfessionalId restringe a busca aos agendamentos de um profissional
 * (quem não tem "appointments.manage" só mexe nos próprios). A barbearia sempre filtra.
 */
export async function changeStatusByStaff(i: {
  appointmentId: string;
  barbershopId: string;
  onlyProfessionalId: string | null;
  to: Status;
  actorId: string;
  note?: string;
  now?: Date;
}): Promise<Result> {
  const now = i.now ?? new Date();
  const appt = await db.appointment.findFirst({
    where: {
      id: i.appointmentId,
      barbershopId: i.barbershopId,
      ...(i.onlyProfessionalId !== null && { professionalId: i.onlyProfessionalId }),
    },
    include: loadInclude,
  });
  if (!appt) return { ok: false, code: "notfound" };
  if (!canTransition(appt.status, i.to, appt.startsAt, now)) return { ok: false, code: "transition" };
  return apply(appt, i.to, i.actorId, now, i.note);
}

/** Cliente cancela o próprio agendamento, respeitando a antecedência mínima da barbearia. */
export async function cancelByClient(i: { appointmentId: string; clientId: string; now?: Date }): Promise<Result> {
  const now = i.now ?? new Date();
  const appt = await db.appointment.findFirst({ where: { id: i.appointmentId, clientId: i.clientId }, include: loadInclude });
  if (!appt) return { ok: false, code: "notfound" };

  const notice = appt.barbershop.cancelMinNoticeMinutes;
  if (!canClientCancel(appt, notice, now)) return { ok: false, code: appt.status === "CONFIRMED" || appt.status === "PENDING" ? "notice" : "transition" };
  return apply(appt, "CANCELED", i.clientId, now, "Cancelado pelo cliente");
}
