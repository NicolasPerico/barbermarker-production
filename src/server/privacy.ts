import { cache } from "react";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { LEGAL_DOCS, RETENTION, pendingDocs, type LegalDoc } from "@/lib/legal";
import { fmtDayShort, fmtTime } from "@/lib/format";
import { kickEmailQueue } from "./email-outbox";
import { notifyUsers } from "./notify";
import { utcParam } from "./sql";

type Tx = Prisma.TransactionClient;
const DAY = 86_400_000;

// ───────────── Aceite dos documentos ─────────────

export async function recordConsent(
  client: Tx | typeof db,
  userId: string,
  docs: LegalDoc[],
  meta: { ip?: string | null; userAgent?: string | null },
) {
  await client.consentRecord.createMany({
    data: docs.map((d) => ({
      userId,
      document: d,
      version: LEGAL_DOCS[d].version,
      ip: meta.ip?.slice(0, 64) ?? null,
      userAgent: meta.userAgent?.slice(0, 255) ?? null,
    })),
  });
}

/** Documentos que a pessoa ainda precisa aceitar (versão nova ou nunca aceita). Uma consulta por requisição. */
export const pendingConsents = cache(async (userId: string) => {
  const rows = await db.consentRecord.findMany({
    where: { userId, document: { in: Object.keys(LEGAL_DOCS) } },
    select: { document: true, version: true },
  });
  return pendingDocs(rows);
});

// ───────────── Acesso e portabilidade (art. 18, II e V) ─────────────

/** Tudo o que está ligado à pessoa, em formato estruturado. Não inclui hash de senha nem tokens. */
export async function exportUserData(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      emailVerifiedAt: true,
      notifyByEmail: true,
      isPlatformAdmin: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const [consents, sessions, appointments, sales, notifications, emails, memberships, ownedSubs, actions] = await Promise.all([
    db.consentRecord.findMany({ where: { userId }, orderBy: { acceptedAt: "asc" }, select: { document: true, version: true, acceptedAt: true, ip: true, userAgent: true } }),
    db.session.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { createdAt: true, expiresAt: true, revokedAt: true, ip: true, userAgent: true } }),
    db.appointment.findMany({
      where: { clientId: userId },
      orderBy: { startsAt: "desc" },
      select: {
        startsAt: true,
        endsAt: true,
        status: true,
        notes: true,
        priceCentsSnapshot: true,
        cancelReason: true,
        createdAt: true,
        barbershop: { select: { name: true, slug: true } },
        service: { select: { name: true } },
        professional: { select: { displayName: true, user: { select: { name: true } } } },
        history: { select: { fromStatus: true, toStatus: true, createdAt: true, note: true }, orderBy: { createdAt: "asc" } },
      },
    }),
    db.sale.findMany({
      where: { clientId: userId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, status: true, totalCents: true, barbershop: { select: { name: true } }, items: { select: { description: true, quantity: true, totalCents: true } } },
    }),
    db.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { title: true, body: true, createdAt: true, readAt: true } }),
    db.emailOutbox.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { toEmail: true, subject: true, status: true, createdAt: true, sentAt: true } }),
    db.membership.findMany({
      where: { userId },
      select: { role: true, status: true, displayName: true, bio: true, createdAt: true, barbershop: { select: { name: true, slug: true } } },
    }),
    db.subscription.findMany({
      where: { barbershop: { memberships: { some: { userId, role: "OWNER" } } }, OR: [{ billingDocument: { not: null } }, { billingEmail: { not: null } }] },
      select: { billingDocument: true, billingEmail: true, barbershop: { select: { name: true } } },
    }),
    db.auditLog.findMany({ where: { actorId: userId }, orderBy: { createdAt: "desc" }, take: 2000, select: { action: true, resourceType: true, createdAt: true, ip: true, barbershop: { select: { name: true } } } }),
  ]);

  const sharedWith = [...new Set([...appointments.map((a) => a.barbershop.name), ...sales.map((s) => s.barbershop.name)])];

  return {
    formato: "BarberMarker — exportação de dados pessoais (LGPD, art. 18)",
    geradoEm: new Date().toISOString(),
    titular: user,
    barbeariasQueTemSeusDados: sharedWith,
    aceitesDeDocumentos: consents,
    acessos: sessions,
    agendamentos: appointments.map((a) => ({
      ...a,
      profissional: a.professional.displayName ?? a.professional.user.name,
      professional: undefined,
    })),
    compras: sales,
    notificacoes: notifications,
    emailsEnviados: emails,
    vinculosComBarbearias: memberships,
    dadosDeCobranca: ownedSubs,
    acoesRegistradas: actions,
  };
}

// ───────────── Eliminação (art. 18, VI) ─────────────

export type DeleteBlock = "owner" | "last_admin";

/** O que impede excluir: ser o único dono ativo de uma barbearia ou o último administrador da plataforma. */
export async function deletionBlockers(userId: string) {
  const [owned, user, admins] = await Promise.all([
    db.membership.findMany({
      where: { userId, role: "OWNER", status: "ACTIVE", barbershop: { status: { not: "INACTIVE" } } },
      select: { barbershopId: true, barbershop: { select: { name: true } } },
    }),
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { isPlatformAdmin: true } }),
    db.user.count({ where: { isPlatformAdmin: true, deletedAt: null } }),
  ]);
  const soleOwner: string[] = [];
  for (const m of owned) {
    const others = await db.membership.count({ where: { barbershopId: m.barbershopId, role: "OWNER", status: "ACTIVE", userId: { not: userId } } });
    if (!others) soleOwner.push(m.barbershop.name);
  }
  return { soleOwner, lastAdmin: user.isPlatformAdmin && admins <= 1 };
}

/**
 * Exclui a conta anonimizando: apaga ou troca tudo o que identifica a pessoa e mantém o que outras partes precisam guardar
 * (atendimentos e vendas da barbearia, já sem o nome; registros de acesso pelo prazo legal; prova dos aceites).
 */
export async function anonymizeUser(userId: string, actor: { id: string; kind: "self" | "admin" }, now = new Date()) {
  const blockers = await deletionBlockers(userId);
  if (blockers.soleOwner.length || blockers.lastAdmin) return { ok: false as const, blockers };

  const anonEmail = `excluido-${userId}@anonimo.invalid`;
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url") + "Aa1!");
  let emails = 0;

  await db.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, deletedAt: true } });
    if (user.deletedAt) return;

    // Horários futuros são cancelados e o profissional é avisado (sem o nome da pessoa).
    const future = await tx.appointment.findMany({
      where: { clientId: userId, startsAt: { gt: now }, status: { in: ["PENDING", "CONFIRMED"] } },
      select: { id: true, status: true, startsAt: true, barbershopId: true, barbershop: { select: { timezone: true } }, professional: { select: { userId: true } } },
    });
    for (const a of future) {
      await tx.appointment.update({
        where: { id: a.id },
        data: { status: "CANCELED", canceledAt: now, canceledById: userId, cancelReason: "Conta do cliente excluída" },
      });
      await tx.appointmentHistory.create({ data: { appointmentId: a.id, fromStatus: a.status, toStatus: "CANCELED", actorId: userId, note: "Conta excluída pelo titular" } });
    }
    emails += await notifyUsers(
      tx,
      future.map((a) => ({
        userId: a.professional.userId,
        barbershopId: a.barbershopId,
        event: "appointment.canceled",
        title: "Agendamento cancelado",
        body: `Um cliente excluiu a conta. O horário de ${fmtDayShort(a.startsAt, a.barbershop.timezone)} às ${fmtTime(a.startsAt, a.barbershop.timezone)} foi liberado.`,
        dedupeKey: `appt:${a.id}:canceled`,
      })),
    );

    // Texto livre escrito pela pessoa sai de todos os atendimentos.
    await tx.appointment.updateMany({ where: { clientId: userId }, data: { notes: null } });

    // Vínculos com barbearias: removidos, sem foto nem descrição pública.
    const photos = await tx.membership.findMany({ where: { userId, photoId: { not: null } }, select: { photoId: true } });
    await tx.membership.updateMany({ where: { userId }, data: { status: "REMOVED", displayName: null, bio: null, photoId: null } });
    if (photos.length) await tx.mediaAsset.deleteMany({ where: { id: { in: photos.map((p) => p.photoId!) } } });

    await tx.notification.deleteMany({ where: { userId } });
    await tx.emailToken.deleteMany({ where: { userId } });
    await tx.emailOutbox.deleteMany({ where: { userId, status: { in: ["PENDING", "SENDING", "FAILED"] } } });
    await tx.emailOutbox.updateMany({ where: { userId }, data: { toEmail: anonEmail, subject: "(removido)", textBody: "", htmlBody: "" } });
    // Registros de acesso ficam pelo prazo legal (6 meses), mas a sessão deixa de valer agora.
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });

    await tx.user.update({
      where: { id: userId },
      data: {
        name: "Conta excluída",
        email: anonEmail,
        phone: null,
        avatarUrl: null,
        passwordHash,
        emailVerifiedAt: null,
        isPlatformAdmin: false,
        notifyByEmail: false,
        failedLogins: 0,
        lockedUntil: null,
        deletedAt: now,
      },
    });
    await tx.auditLog.create({
      data: {
        action: actor.kind === "self" ? "lgpd.account.delete" : "lgpd.account.delete_by_admin",
        resourceType: "User",
        resourceId: userId,
        actorId: actor.kind === "self" ? null : actor.id,
        after: { canceledAppointments: future.length },
      },
    });
  });
  if (emails) kickEmailQueue();
  return { ok: true as const };
}

// ───────────── Retenção (art. 15 e 16): limpeza periódica ─────────────

export async function applyRetention(now = new Date()) {
  const ago = (days: number) => new Date(+now - days * DAY);

  const sessions = await db.$executeRaw`
    DELETE FROM "Session" WHERE "expiresAt" < ${utcParam(ago(RETENTION.sessionsDays))}
       OR ("revokedAt" IS NOT NULL AND "revokedAt" < ${utcParam(ago(RETENTION.sessionsDays))})`;
  const tokens = await db.emailToken.deleteMany({ where: { expiresAt: { lt: ago(RETENTION.tokensDays) } } });
  const emails = await db.emailOutbox.deleteMany({ where: { status: { in: ["SENT", "FAILED"] }, createdAt: { lt: ago(RETENTION.emailsDays) } } });
  const notifications = await db.notification.deleteMany({
    where: { OR: [{ readAt: { lt: ago(RETENTION.notificationsReadDays) } }, { createdAt: { lt: ago(RETENTION.notificationsAnyDays) } }] },
  });
  const events = await db.paymentEvent.deleteMany({ where: { processedAt: { not: null }, receivedAt: { lt: ago(RETENTION.paymentEventsDays) } } });

  // Contas nunca confirmadas e sem nenhum uso: não há motivo para guardar.
  const stale = await db.user.findMany({
    where: {
      deletedAt: null,
      emailVerifiedAt: null,
      isPlatformAdmin: false,
      createdAt: { lt: ago(RETENTION.unverifiedAccountDays) },
      appointments: { none: {} },
      memberships: { none: {} },
      sessions: { none: { createdAt: { gt: ago(RETENTION.unverifiedAccountDays) } } },
    },
    select: { id: true },
    take: 200,
  });
  let staleAccounts = 0;
  for (const u of stale) {
    // Sem atendimentos nem vínculos, a conta pode sumir de vez (sessões, avisos e aceites vão junto).
    const used = await db.sale.count({ where: { clientId: u.id } });
    if (used) continue;
    await db.user.delete({ where: { id: u.id } }).then(() => staleAccounts++).catch(() => undefined);
  }

  return { sessions, tokens: tokens.count, emails: emails.count, notifications: notifications.count, paymentEvents: events.count, staleAccounts };
}
