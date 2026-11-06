"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { revokeAllSessions } from "@/lib/auth/session";
import { sendVerificationEmail } from "@/server/account";
import { kickEmailQueue } from "@/server/email-outbox";
import { anonymizeUser } from "@/server/privacy";

// Ferramentas de suporte sobre contas. Todas exigem administrador da plataforma e ficam na auditoria.

async function target(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const id = String(formData.get("userId") ?? "");
  const user = await db.user.findUnique({ where: { id } });
  if (!user) redirect("/admin/usuarios");
  return { admin, user };
}

const back = (id: string, ok: string) => {
  revalidatePath(`/admin/usuarios/${id}`);
  redirect(`/admin/usuarios/${id}?ok=${ok}`);
};

export async function revokeSessionsAction(formData: FormData) {
  const { admin, user } = await target(formData);
  await revokeAllSessions(user.id);
  await audit({ action: "admin.user.sessions.revoke", resourceType: "User", resourceId: user.id, actorId: admin.id });
  back(user.id, "sessoes");
}

export async function unlockUserAction(formData: FormData) {
  const { admin, user } = await target(formData);
  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  await audit({
    action: "admin.user.unlock",
    resourceType: "User",
    resourceId: user.id,
    actorId: admin.id,
    before: { failedLogins: user.failedLogins, lockedUntil: user.lockedUntil?.toISOString() ?? null },
  });
  back(user.id, "desbloqueado");
}

export async function resendVerificationAdminAction(formData: FormData) {
  const { admin, user } = await target(formData);
  if (!user.emailVerifiedAt) {
    await sendVerificationEmail(user);
    kickEmailQueue();
    await audit({ action: "admin.user.verification.resend", resourceType: "User", resourceId: user.id, actorId: admin.id });
  }
  back(user.id, "verificacao");
}

/** Liga/desliga administrador da plataforma. Ninguém tira o próprio acesso (evita ficar sem administrador). */
export async function setPlatformAdminAction(formData: FormData) {
  const { admin, user } = await target(formData);
  const on = formData.get("on") === "1";
  if (user.id === admin.id && !on) back(user.id, "proprio");
  if (user.isPlatformAdmin !== on) {
    await db.user.update({ where: { id: user.id }, data: { isPlatformAdmin: on } });
    await audit({
      action: on ? "admin.user.platform_admin.grant" : "admin.user.platform_admin.revoke",
      resourceType: "User",
      resourceId: user.id,
      actorId: admin.id,
      before: { isPlatformAdmin: user.isPlatformAdmin },
      after: { isPlatformAdmin: on },
    });
  }
  back(user.id, on ? "admin" : "semadmin");
}

/** Exclusão a pedido do titular (recebido pelo encarregado). Mesmas regras da exclusão feita pela própria pessoa. */
export async function anonymizeUserAdminAction(formData: FormData) {
  const { admin, user } = await target(formData);
  if (formData.get("confirm") !== "on" || user.id === admin.id) back(user.id, "bloqueado");
  const r = await anonymizeUser(user.id, { id: admin.id, kind: "admin" });
  back(user.id, r.ok ? "anonimizado" : "bloqueado");
}
