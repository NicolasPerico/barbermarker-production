"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { ActionState } from "@/lib/form-state";
import { requireTenantWrite } from "@/lib/tenant/guard";
import { windowsAreValid, type Window } from "@/lib/scheduling/slots";
import { HM_RE, addDays, isValidDate, zonedToUtc } from "@/lib/scheduling/time";

type Tenant = Awaited<ReturnType<typeof requireTenantWrite>>;

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/**
 * Quem pode mexer no expediente de quem:
 * - o próprio profissional, se tem "agenda.view";
 * - qualquer profissional da barbearia, se tem "schedule.manage".
 * O vínculo-alvo é sempre buscado dentro da barbearia do contexto.
 */
async function scheduleTarget(t: Tenant, membershipId: string) {
  const isOwn = membershipId === t.membership?.id;
  const allowed = t.can("schedule.manage") || (isOwn && t.can("agenda.view"));
  if (!allowed) notFound();
  const m = await db.membership.findFirst({
    where: { id: membershipId, barbershopId: t.barbershopId, status: "ACTIVE" },
    select: { id: true },
  });
  if (!m) notFound();
  return m;
}

/** Lê pares de horário "início/fim". Ambos vazios = faixa não usada; só um preenchido = erro. */
function readRange(fd: FormData, startKey: string, endKey: string): Window | null | "invalid" {
  const s = str(fd, startKey);
  const e = str(fd, endKey);
  if (!s && !e) return null;
  if (!HM_RE.test(s) || !HM_RE.test(e)) return "invalid";
  return { start: s, end: e };
}

// ───────────── Escala semanal do profissional ─────────────

export async function saveScheduleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug);
  const target = await scheduleTarget(t, str(formData, "membershipId"));

  const rows: { weekday: number; startsAt: string; endsAt: string }[] = [];
  for (let d = 0; d < 7; d++) {
    const day: Window[] = [];
    for (let i = 0; i < 2; i++) {
      const r = readRange(formData, `s-${d}-${i}`, `e-${d}-${i}`);
      if (r === "invalid") return { message: "Preencha início e fim de cada faixa, ou deixe as duas em branco." };
      if (r) day.push(r);
    }
    if (!windowsAreValid(day))
      return { message: "Em algum dia, o fim vem antes do início ou as duas faixas se sobrepõem." };
    rows.push(...day.map((w) => ({ weekday: d, startsAt: w.start, endsAt: w.end })));
  }

  await db.$transaction(async (tx) => {
    await tx.workSchedule.deleteMany({ where: { membershipId: target.id } });
    if (rows.length) await tx.workSchedule.createMany({ data: rows.map((r) => ({ ...r, membershipId: target.id })) });
    await tx.auditLog.create({
      data: {
        barbershopId: t.barbershopId,
        actorId: t.user.id,
        action: "schedule.update",
        resourceType: "Membership",
        resourceId: target.id,
        after: { rows },
      },
    });
  });
  revalidatePath(`/b/${slug}/expediente`);
  return { ok: true, message: "Expediente salvo." };
}

// ───────────── Bloqueios (folga, férias, feriado) ─────────────

export async function createBlockAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug);
  const scope = str(formData, "scope"); // "shop" ou id do vínculo

  let membershipId: string | null = null;
  if (scope === "shop") {
    if (!t.can("schedule.manage")) notFound();
  } else {
    membershipId = (await scheduleTarget(t, scope)).id;
  }

  const startDate = str(formData, "startDate");
  const endDate = str(formData, "endDate") || startDate;
  const startTime = str(formData, "startTime");
  const endTime = str(formData, "endTime");
  if (!isValidDate(startDate) || !isValidDate(endDate)) return { message: "Informe datas válidas." };
  if ((startTime && !HM_RE.test(startTime)) || (endTime && !HM_RE.test(endTime)))
    return { message: "Informe horários válidos ou deixe-os em branco para bloquear o dia inteiro." };

  const tz = t.shop.timezone;
  // Sem horário = dia inteiro: do início do primeiro dia ao início do dia seguinte ao último.
  const startsAt = zonedToUtc(startDate, startTime || "00:00", tz);
  const endsAt = endTime ? zonedToUtc(endDate, endTime, tz) : zonedToUtc(addDays(endDate, 1), "00:00", tz);
  if (+endsAt <= +startsAt) return { message: "O fim do bloqueio precisa ser depois do início." };
  if (+endsAt - +startsAt > 366 * 86_400_000) return { message: "Um bloqueio pode durar no máximo um ano." };

  const reason = str(formData, "reason").slice(0, 120) || null;
  const block = await db.timeBlock.create({
    data: { barbershopId: t.barbershopId, membershipId, startsAt, endsAt, reason },
  });
  await audit({
    action: "schedule.block.create",
    resourceType: "TimeBlock",
    resourceId: block.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    after: { membershipId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), reason },
  });
  revalidatePath(`/b/${slug}/expediente`);
  return { ok: true, message: "Bloqueio criado. Agendamentos que já existiam no período continuam marcados." };
}

export async function deleteBlockAction(formData: FormData) {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug);
  const block = await db.timeBlock.findFirst({
    where: { id: str(formData, "blockId"), barbershopId: t.barbershopId },
  });
  if (!block) return;
  if (block.membershipId === null) {
    if (!t.can("schedule.manage")) notFound();
  } else {
    await scheduleTarget(t, block.membershipId);
  }
  await db.timeBlock.delete({ where: { id: block.id } });
  await audit({
    action: "schedule.block.delete",
    resourceType: "TimeBlock",
    resourceId: block.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    before: { membershipId: block.membershipId, startsAt: block.startsAt.toISOString(), endsAt: block.endsAt.toISOString() },
  });
  revalidatePath(`/b/${slug}/expediente`);
}

// ───────────── Horário da barbearia e política de cancelamento ─────────────

export async function saveShopHoursAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "schedule.manage");

  const rows: { weekday: number; opensAt: string; closesAt: string }[] = [];
  for (let d = 0; d < 7; d++) {
    const r = readRange(formData, `o-${d}`, `c-${d}`);
    if (r === "invalid") return { message: "Preencha abertura e fechamento, ou deixe os dois em branco para fechado." };
    if (r) {
      if (!windowsAreValid([r])) return { message: "O fechamento precisa ser depois da abertura." };
      rows.push({ weekday: d, opensAt: r.start, closesAt: r.end });
    }
  }

  const noticeHours = Number(str(formData, "cancelNoticeHours"));
  if (!Number.isInteger(noticeHours) || noticeHours < 0 || noticeHours > 168)
    return { message: "A antecedência para cancelar deve ser de 0 a 168 horas." };

  await db.$transaction(async (tx) => {
    await tx.businessHours.deleteMany({ where: { barbershopId: t.barbershopId } });
    if (rows.length) await tx.businessHours.createMany({ data: rows.map((r) => ({ ...r, barbershopId: t.barbershopId })) });
    await tx.barbershop.update({
      where: { id: t.barbershopId },
      data: { cancelMinNoticeMinutes: noticeHours * 60 },
    });
    await tx.auditLog.create({
      data: {
        barbershopId: t.barbershopId,
        actorId: t.user.id,
        action: "shop.hours.update",
        resourceType: "Barbershop",
        resourceId: t.barbershopId,
        before: { cancelMinNoticeMinutes: t.shop.cancelMinNoticeMinutes },
        after: { rows, cancelMinNoticeMinutes: noticeHours * 60 },
      },
    });
  });
  revalidatePath(`/b/${slug}/expediente`);
  return { ok: true, message: "Horário da barbearia salvo." };
}
