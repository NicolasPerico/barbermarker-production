"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getCurrentUser, destroySession, revokeAllSessions, createSession } from "@/lib/auth/session";
import { hashPassword, passwordErrors, verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/auth/rate-limit";
import type { ActionState } from "@/lib/form-state";
import { sendVerificationEmail } from "@/server/account";
import { kickEmailQueue } from "@/server/email-outbox";
import { anonymizeUser, pendingConsents, recordConsent } from "@/server/privacy";

async function me() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/conta");
  return user;
}

async function requestMeta() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, userAgent: h.get("user-agent") };
}

/** Aceite dos Termos e da Política (cadastro antigo ou versão nova). */
export async function acceptConsentAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await me();
  if (formData.get("accept") !== "on") return { errors: { accept: ["Marque que leu e concorda para continuar"] } };
  const pending = await pendingConsents(user.id);
  if (pending.length) {
    await recordConsent(db, user.id, pending, await requestMeta());
    await audit({ action: "lgpd.consent.accept", resourceType: "User", resourceId: user.id, actorId: user.id, after: { docs: pending } });
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Obrigado! Pode continuar." };
}

const profileSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome completo").max(120),
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v.length >= 10 && v.length <= 13, "Informe um telefone com DDD"),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido").max(160),
  currentPassword: z.string().optional(),
});

/** Correção de dados (art. 18, III). Trocar o e-mail pede a senha e uma nova confirmação. */
export async function updateProfileAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await me();
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const { name, phone, email, currentPassword } = parsed.data;
  const emailChanged = email !== user.email;

  if (emailChanged) {
    if (!(await rateLimit(`email-change:${user.id}`, 5, 60 * 60_000)).ok) return { message: "Muitas tentativas. Aguarde um pouco." };
    if (!(await verifyPassword(currentPassword ?? "", user.passwordHash))) return { errors: { currentPassword: ["Para trocar o e-mail, confirme sua senha atual"] } };
  }
  const errors: Record<string, string[]> = {};
  const [byEmail, byPhone] = await Promise.all([
    emailChanged ? db.user.findUnique({ where: { email }, select: { id: true } }) : null,
    phone !== user.phone ? db.user.findUnique({ where: { phone }, select: { id: true } }) : null,
  ]);
  if (byEmail) errors.email = ["Este e-mail já está em uso"];
  if (byPhone) errors.phone = ["Este telefone já está em uso"];
  if (Object.keys(errors).length) return { errors };

  const updated = await db.user.update({
    where: { id: user.id },
    data: { name, phone, ...(emailChanged && { email, emailVerifiedAt: null }) },
  });
  await audit({
    action: "user.profile.update",
    resourceType: "User",
    resourceId: user.id,
    actorId: user.id,
    // Só quais campos mudaram, nunca os valores: a auditoria não pode guardar dados pessoais que a exclusão da conta apagaria.
    after: { fields: [name !== user.name && "name", phone !== user.phone && "phone", emailChanged && "email"].filter(Boolean) },
  });
  if (emailChanged) {
    await sendVerificationEmail(updated).catch((e) => console.error("[conta] verificação", e));
    kickEmailQueue();
  }
  revalidatePath("/", "layout");
  return { ok: true, message: emailChanged ? "Dados salvos. Enviamos um link para confirmar o novo e-mail." : "Dados salvos." };
}

const passwordSchema = z
  .object({ currentPassword: z.string().min(1, "Informe a senha atual"), password: z.string(), confirmPassword: z.string() })
  .superRefine((v, ctx) => {
    const missing = passwordErrors(v.password);
    if (missing.length) ctx.addIssue({ code: "custom", path: ["password"], message: `Falta: ${missing.join(", ").toLowerCase()}` });
    if (v.password !== v.confirmPassword) ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "As senhas não são iguais" });
  });

/** Troca de senha logado: encerra as outras sessões e mantém esta. */
export async function changePasswordAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await me();
  if (!(await rateLimit(`password-change:${user.id}`, 5, 15 * 60_000)).ok) return { message: "Muitas tentativas. Aguarde alguns minutos." };
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  if (!(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) return { errors: { currentPassword: ["Senha atual incorreta"] } };

  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.password) } });
  await revokeAllSessions(user.id);
  await createSession(user.id);
  await audit({ action: "user.password.change", resourceType: "User", resourceId: user.id, actorId: user.id });
  return { ok: true, message: "Senha trocada. Outras sessões abertas foram encerradas." };
}

export async function revokeOtherSessionsAction() {
  const user = await me();
  await revokeAllSessions(user.id);
  await createSession(user.id);
  await audit({ action: "user.sessions.revoke", resourceType: "User", resourceId: user.id, actorId: user.id });
  redirect("/conta?sessoes=1");
}

/** Exclusão da conta (art. 18, VI). Exige senha e a palavra EXCLUIR. */
export async function deleteAccountAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await me();
  if (!(await rateLimit(`account-delete:${user.id}`, 5, 15 * 60_000)).ok) return { message: "Muitas tentativas. Aguarde alguns minutos." };
  if (String(formData.get("confirmWord") ?? "").trim().toUpperCase() !== "EXCLUIR") return { errors: { confirmWord: ["Digite EXCLUIR para confirmar"] } };
  if (!(await verifyPassword(String(formData.get("password") ?? ""), user.passwordHash))) return { errors: { password: ["Senha incorreta"] } };

  const r = await anonymizeUser(user.id, { id: user.id, kind: "self" });
  if (!r.ok) {
    return {
      message: r.blockers.lastAdmin
        ? "Você é o único administrador da plataforma. Nomeie outro administrador antes de excluir a conta."
        : `Você é o único proprietário de: ${r.blockers.soleOwner.join(", ")}. Convide outro proprietário ou peça o encerramento da barbearia antes de excluir a conta.`,
    };
  }
  await destroySession();
  redirect("/entrar?conta=excluida");
}

