import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { appOrigin } from "@/lib/app-origin";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { invitationTemplate } from "@/lib/email/templates";
import { enqueueEmail, kickEmailQueue } from "./email-outbox";
import { notifyUsers } from "./notify";
import { assertMemberSlotOnAccept, assertProfessionalSlot, LIMIT_MESSAGES, PlanLimitError } from "./billing";

export const INVITE_TTL_DAYS = 7;

export const inviteUrl = (origin: string, token: string) => `${origin}/convite/${token}`;

export function inviteExpiry(): Date {
  return new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000);
}

/**
 * Cria um convite de profissional. Só o hash do token é gravado; o token bruto
 * volta uma única vez para o chamador montar o link.
 * Convites pendentes anteriores para o mesmo e-mail e barbearia são cancelados.
 */
export async function createInvitation(input: {
  barbershopId: string;
  email: string;
  groupIds: string[];
  actorId: string;
}) {
  const email = input.email.trim().toLowerCase();

  // Cada grupo precisa pertencer a esta barbearia (isolamento entre empresas).
  if (input.groupIds.length) {
    const count = await db.permissionGroup.count({
      where: { id: { in: input.groupIds }, barbershopId: input.barbershopId },
    });
    if (count !== input.groupIds.length) return { ok: false as const, error: "Grupo inválido." };
  }

  const existing = await db.membership.findFirst({
    where: { barbershopId: input.barbershopId, status: "ACTIVE", user: { email } },
    select: { id: true },
  });
  if (existing) return { ok: false as const, error: "Essa pessoa já faz parte da equipe." };

  const shop = await db.barbershop.findUnique({ where: { id: input.barbershopId }, select: { name: true } });
  if (!shop) return { ok: false as const, error: "Barbearia não encontrada." };

  const { token, tokenHash } = generateToken();
  const url = inviteUrl(await appOrigin(), token);
  let invitation;
  try {
    invitation = await db.$transaction(async (tx) => {
    // Serializa convites e aceites da mesma barbearia: dois convites simultâneos não ocupam a mesma vaga do plano.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"members:" + input.barbershopId}))`;
    await tx.invitation.updateMany({
      where: { barbershopId: input.barbershopId, email, status: "PENDING" },
      data: { status: "CANCELED" },
    });
    await assertProfessionalSlot(tx, input.barbershopId);
    const inv = await tx.invitation.create({
      data: {
        barbershopId: input.barbershopId,
        email,
        role: "PROFESSIONAL",
        tokenHash,
        invitedById: input.actorId,
        expiresAt: inviteExpiry(),
        groups: { create: input.groupIds.map((groupId) => ({ groupId })) },
      },
    });
    await tx.auditLog.create({
      data: {
        barbershopId: input.barbershopId,
        actorId: input.actorId,
        action: "staff.invite",
        resourceType: "Invitation",
        resourceId: inv.id,
        after: { email, groupIds: input.groupIds },
      },
    });
    // Quem já tem conta também vê o convite dentro do sistema (sino e painel), não só no e-mail.
    const invitee = await tx.user.findFirst({ where: { email, deletedAt: null }, select: { id: true } });
    if (invitee) {
      await notifyUsers(tx, [
        {
          userId: invitee.id,
          barbershopId: input.barbershopId,
          event: "staff.invited",
          title: "Convite para a equipe",
          body: `A ${shop.name} convidou você para entrar na equipe. Aceite pelo seu painel.`,
          dedupeKey: `invite:${inv.id}:notice`,
          link: "/painel",
        },
      ]);
    }
    await enqueueEmail(tx, {
      to: email,
      content: invitationTemplate({ shopName: shop.name, role: "PROFESSIONAL", url, days: INVITE_TTL_DAYS }),
      template: "invitation",
      barbershopId: input.barbershopId,
      dedupeKey: `invite:${inv.id}`,
      sensitive: true,
    });
    return inv;
    });
  } catch (e) {
    if (e instanceof PlanLimitError) return { ok: false as const, error: LIMIT_MESSAGES[e.limit] };
    throw e;
  }
  kickEmailQueue();

  return { ok: true as const, token, url, invitationId: invitation.id };
}

export type AcceptResult =
  | { ok: true; slug: string }
  | { ok: false; reason: "invalid" | "used" | "expired" | "wrong_email" | "shop_unavailable" | "limit" | "unverified" };

const acceptInclude = { groups: true, barbershop: { select: { slug: true, status: true } } } as const;

/** Aceita um convite pelo link do e-mail. O token prova que a pessoa recebeu o e-mail. */
export async function acceptInvitation(token: string, user: { id: string; email: string }): Promise<AcceptResult> {
  const inv = await db.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: acceptInclude });
  return acceptLoaded(inv, user);
}

/**
 * Aceita um convite de dentro do sistema (painel), sem o link do e-mail.
 * Sem token, a posse do e-mail é provada pela confirmação de e-mail da conta.
 */
export async function acceptInvitationById(
  id: string,
  user: { id: string; email: string; emailVerifiedAt: Date | null },
): Promise<AcceptResult> {
  if (!user.emailVerifiedAt) return { ok: false, reason: "unverified" };
  const inv = await db.invitation.findUnique({ where: { id }, include: acceptInclude });
  return acceptLoaded(inv, user);
}

/** Recusa um convite endereçado ao e-mail da pessoa logada. */
export async function declineInvitation(id: string, user: { id: string; email: string }): Promise<boolean> {
  const inv = await db.invitation.findUnique({ where: { id }, select: { id: true, email: true, barbershopId: true } });
  if (!inv || inv.email.toLowerCase() !== user.email.toLowerCase()) return false;
  const r = await db.invitation.updateMany({ where: { id: inv.id, status: "PENDING" }, data: { status: "CANCELED" } });
  if (r.count === 1) {
    await db.auditLog.create({
      data: {
        barbershopId: inv.barbershopId,
        actorId: user.id,
        action: "staff.invite.decline",
        resourceType: "Invitation",
        resourceId: inv.id,
      },
    });
  }
  return r.count === 1;
}

/** Convites pendentes e válidos para o e-mail da pessoa (mostrados no painel e em "Meus agendamentos"). */
export async function pendingInvitationsFor(email: string) {
  return db.invitation.findMany({
    where: {
      email: email.trim().toLowerCase(),
      status: "PENDING",
      expiresAt: { gt: new Date() },
      barbershop: { status: "ACTIVE" },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, role: true, expiresAt: true, barbershop: { select: { name: true, city: true } } },
  });
}

type LoadedInvitation = Prisma.InvitationGetPayload<{ include: typeof acceptInclude }> | null;

/** O "claim" por updateMany garante que dois cliques simultâneos não aceitem duas vezes. */
async function acceptLoaded(inv: LoadedInvitation, user: { id: string; email: string }): Promise<AcceptResult> {
  if (!inv) return { ok: false, reason: "invalid" };
  if (inv.status !== "PENDING") return { ok: false, reason: "used" };
  if (inv.expiresAt < new Date()) {
    await db.invitation.updateMany({ where: { id: inv.id, status: "PENDING" }, data: { status: "EXPIRED" } });
    return { ok: false, reason: "expired" };
  }
  if (inv.email.toLowerCase() !== user.email.toLowerCase()) return { ok: false, reason: "wrong_email" };
  if (inv.barbershop.status !== "ACTIVE") return { ok: false, reason: "shop_unavailable" };

  let claimed: boolean;
  try {
  claimed = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"members:" + inv.barbershopId}))`;
    const claim = await tx.invitation.updateMany({
      where: { id: inv.id, status: "PENDING" },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });
    if (claim.count !== 1) return false;

    const current = await tx.membership.findUnique({
      where: { userId_barbershopId: { userId: user.id, barbershopId: inv.barbershopId } },
    });

    // Quem já está ativo não ocupa vaga nova; os demais precisam caber no plano.
    if (current?.status !== "ACTIVE") await assertMemberSlotOnAccept(tx, inv.barbershopId);

    let membershipId: string;
    if (current) {
      // Nunca rebaixa um proprietário por meio de convite.
      const updated = await tx.membership.update({
        where: { id: current.id },
        data: { status: "ACTIVE", role: current.role === "OWNER" ? "OWNER" : inv.role },
      });
      membershipId = updated.id;
    } else {
      const created = await tx.membership.create({
        data: { userId: user.id, barbershopId: inv.barbershopId, role: inv.role },
      });
      membershipId = created.id;
    }

    if (inv.groups.length) {
      await tx.membershipGroup.createMany({
        data: inv.groups.map((g) => ({ membershipId, groupId: g.groupId })),
        skipDuplicates: true,
      });
    }

    await tx.auditLog.create({
      data: {
        barbershopId: inv.barbershopId,
        actorId: user.id,
        action: "staff.invite.accept",
        resourceType: "Membership",
        resourceId: membershipId,
        after: { invitationId: inv.id, role: inv.role },
      },
    });
    return true;
  });

  } catch (e) {
    if (e instanceof PlanLimitError) return { ok: false, reason: "limit" };
    throw e;
  }
  if (!claimed) return { ok: false, reason: "used" };
  return { ok: true, slug: inv.barbershop.slug };
}
