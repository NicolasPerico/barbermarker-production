import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { appOrigin } from "@/lib/app-origin";
import { hashPassword } from "@/lib/auth/password";
import { generateToken, hashToken } from "@/lib/auth/tokens";
import { passwordChangedTemplate, passwordResetTemplate, verifyEmailTemplate } from "@/lib/email/templates";
import { enqueueEmail, kickEmailQueue } from "./email-outbox";

export const VERIFY_TTL_HOURS = 24;
export const RESET_TTL_MINUTES = 60;

/**
 * Gera um link novo de confirmação de e-mail e põe na fila. Links anteriores ainda não usados deixam de valer,
 * então só o e-mail mais recente funciona.
 */
export async function sendVerificationEmail(user: { id: string; name: string; email: string }) {
  const { token, tokenHash } = generateToken();
  const url = `${await appOrigin()}/verificar-email/${token}`;
  await db.$transaction(async (tx) => {
    await tx.emailToken.updateMany({
      where: { userId: user.id, kind: "VERIFY_EMAIL", usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.emailToken.create({
      data: { userId: user.id, kind: "VERIFY_EMAIL", tokenHash, expiresAt: new Date(Date.now() + VERIFY_TTL_HOURS * 3_600_000) },
    });
    await enqueueEmail(tx, {
      to: user.email,
      content: verifyEmailTemplate({ name: user.name, url, hours: VERIFY_TTL_HOURS }),
      template: "verify_email",
      userId: user.id,
      sensitive: true,
    });
  });
  kickEmailQueue();
}

export type TokenCheck = "ok" | "invalid" | "expired";

/** Só consulta (para a página decidir o que mostrar); não consome o token. */
export async function checkEmailToken(token: string, kind: "VERIFY_EMAIL" | "RESET_PASSWORD"): Promise<TokenCheck> {
  const t = await db.emailToken.findUnique({ where: { tokenHash: hashToken(token) }, select: { kind: true, usedAt: true, expiresAt: true } });
  if (!t || t.kind !== kind || t.usedAt) return "invalid";
  if (t.expiresAt < new Date()) return "expired";
  return "ok";
}

/**
 * Consome o token de forma atômica: o updateMany só acerta uma linha se o token ainda não foi usado e não venceu.
 * Dois cliques ao mesmo tempo: um confirma, o outro recebe "invalid".
 */
async function claimToken(tx: Prisma.TransactionClient, token: string, kind: "VERIFY_EMAIL" | "RESET_PASSWORD") {
  const tokenHash = hashToken(token);
  const now = new Date();
  const claim = await tx.emailToken.updateMany({
    where: { tokenHash, kind, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claim.count !== 1) return null;
  return tx.emailToken.findUnique({ where: { tokenHash }, select: { userId: true } });
}

export async function confirmEmail(token: string): Promise<{ ok: true; userId: string } | { ok: false }> {
  return db.$transaction(async (tx) => {
    const t = await claimToken(tx, token, "VERIFY_EMAIL");
    if (!t) return { ok: false as const };
    await tx.user.updateMany({ where: { id: t.userId, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    await tx.auditLog.create({ data: { actorId: t.userId, action: "user.email.verify", resourceType: "User", resourceId: t.userId } });
    return { ok: true as const, userId: t.userId };
  });
}

/**
 * Pedido de redefinição. Sempre termina "em silêncio": quem chama mostra a mesma mensagem exista ou não a conta,
 * para o formulário não revelar quais e-mails estão cadastrados.
 */
export async function requestPasswordReset(email: string, ip: string | null) {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, email: true, deletedAt: true } });
  if (!user || user.deletedAt) return;

  const { token, tokenHash } = generateToken();
  const url = `${await appOrigin()}/redefinir-senha/${token}`;
  await db.$transaction(async (tx) => {
    await tx.emailToken.updateMany({ where: { userId: user.id, kind: "RESET_PASSWORD", usedAt: null }, data: { usedAt: new Date() } });
    await tx.emailToken.create({
      data: { userId: user.id, kind: "RESET_PASSWORD", tokenHash, expiresAt: new Date(Date.now() + RESET_TTL_MINUTES * 60_000) },
    });
    await enqueueEmail(tx, {
      to: user.email,
      content: passwordResetTemplate({ name: user.name, url, minutes: RESET_TTL_MINUTES }),
      template: "password_reset",
      userId: user.id,
      sensitive: true,
    });
    await tx.auditLog.create({ data: { actorId: user.id, action: "user.password.reset_request", resourceType: "User", resourceId: user.id, ip } });
  });
  kickEmailQueue();
}

/**
 * Troca a senha com o token do e-mail. Na mesma transação: consome o token, grava a senha, desbloqueia a conta,
 * revoga todas as sessões e avisa por e-mail. Quem abriu o link provou ter acesso à caixa, então o e-mail fica confirmado.
 */
export async function resetPassword(token: string, newPassword: string, ip: string | null): Promise<boolean> {
  const passwordHash = await hashPassword(newPassword);
  const origin = await appOrigin();
  const done = await db.$transaction(async (tx) => {
    const t = await claimToken(tx, token, "RESET_PASSWORD");
    if (!t) return false;
    const user = await tx.user.findUnique({ where: { id: t.userId }, select: { id: true, name: true, email: true, emailVerifiedAt: true } });
    if (!user) return false;
    const now = new Date();
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, failedLogins: 0, lockedUntil: null, emailVerifiedAt: user.emailVerifiedAt ?? now },
    });
    await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
    // Outros links de redefinição que ainda estivessem abertos deixam de valer.
    await tx.emailToken.updateMany({ where: { userId: user.id, kind: "RESET_PASSWORD", usedAt: null }, data: { usedAt: now } });
    await enqueueEmail(tx, {
      to: user.email,
      content: passwordChangedTemplate({ name: user.name, url: `${origin}/entrar` }),
      template: "password_changed",
      userId: user.id,
    });
    await tx.auditLog.create({ data: { actorId: user.id, action: "user.password.reset", resourceType: "User", resourceId: user.id, ip } });
    return true;
  });
  if (done) kickEmailQueue();
  return done;
}
