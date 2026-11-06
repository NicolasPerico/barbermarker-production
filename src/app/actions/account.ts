"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { passwordErrors } from "@/lib/auth/password";
import { rateLimit } from "@/lib/auth/rate-limit";
import { getCurrentUser } from "@/lib/auth/session";
import type { ActionState } from "@/lib/form-state";
import { confirmEmail, requestPasswordReset, resetPassword, sendVerificationEmail } from "@/server/account";
import { processEmailQueue } from "@/server/email-outbox";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

const SENT = "Se existir uma conta com esse e-mail, você vai receber um link para criar uma nova senha em instantes.";

export async function forgotPasswordAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.string().trim().toLowerCase().email().safeParse(formData.get("email"));
  if (!parsed.success) return { errors: { email: ["Informe um e-mail válido"] } };
  const email = parsed.data;
  const ip = await clientIp();

  // Limites por IP e por e-mail: ninguém usa o formulário para lotar a caixa de outra pessoa.
  if (!(await rateLimit(`reset:ip:${ip}`, 10, 15 * 60_000)).ok || !(await rateLimit(`reset:email:${email}`, 3, 60 * 60_000)).ok)
    return { ok: true, message: SENT };

  // O trabalho acontece depois da resposta: o tempo de resposta é o mesmo exista ou não a conta.
  after(async () => {
    try {
      await requestPasswordReset(email, ip === "unknown" ? null : ip);
      await processEmailQueue();
    } catch (e) {
      console.error("[senha] falha ao pedir redefinição", e);
    }
  });
  return { ok: true, message: SENT };
}

const resetSchema = z
  .object({ token: z.string().min(10), password: z.string(), confirmPassword: z.string() })
  .superRefine((v, ctx) => {
    const missing = passwordErrors(v.password);
    if (missing.length) ctx.addIssue({ code: "custom", path: ["password"], message: `Falta: ${missing.join(", ").toLowerCase()}` });
    if (v.password !== v.confirmPassword)
      ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "As senhas não são iguais" });
  });

export async function resetPasswordAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const ip = await clientIp();
  if (!(await rateLimit(`reset:confirm:${ip}`, 10, 15 * 60_000)).ok) return { message: "Muitas tentativas. Aguarde alguns minutos." };

  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const ok = await resetPassword(parsed.data.token, parsed.data.password, ip === "unknown" ? null : ip);
  if (!ok) return { message: "Este link já foi usado ou expirou. Peça um novo em “Esqueci minha senha”." };
  redirect("/entrar?senha=redefinida");
}

export async function confirmEmailAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const ip = await clientIp();
  if (!(await rateLimit(`verify:confirm:${ip}`, 20, 15 * 60_000)).ok) return { message: "Muitas tentativas. Aguarde alguns minutos." };
  const r = await confirmEmail(String(formData.get("token") ?? ""));
  if (!r.ok) return { message: "Este link já foi usado ou expirou. Entre na sua conta e peça um novo." };
  return { ok: true, message: "E-mail confirmado. Obrigado!" };
}

export async function resendVerificationAction(_: ActionState): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  if (user.emailVerifiedAt) return { ok: true, message: "Seu e-mail já está confirmado." };
  if (!(await rateLimit(`verify:resend:${user.id}`, 3, 60 * 60_000)).ok)
    return { message: "Você já pediu alguns e-mails há pouco. Confira a caixa de spam ou tente mais tarde." };
  await sendVerificationEmail(user);
  return { ok: true, message: `Enviamos um novo link para ${user.email}.` };
}
