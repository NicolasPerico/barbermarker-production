"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { hashPassword, passwordErrors, verifyPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/auth/rate-limit";
import { createSession, destroySession } from "@/lib/auth/session";
import { safeNext } from "@/lib/safe-redirect";
import { sendVerificationEmail } from "@/server/account";
import { recordConsent } from "@/server/privacy";

export type FormState = { errors?: Record<string, string[]>; message?: string; values?: Record<string, string> } | undefined;

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

const registerSchema = z
  .object({
    name: z.string().trim().min(3, "Informe o nome completo").max(120),
    email: z.string().trim().toLowerCase().email("Informe um e-mail válido"),
    phone: z
      .string()
      .transform((v) => v.replace(/\D/g, ""))
      .refine((v) => v.length >= 10 && v.length <= 13, "Informe um telefone com DDD"),
    password: z.string(),
    confirmPassword: z.string(),
    acceptTerms: z.literal("on", { errorMap: () => ({ message: "Para criar a conta, aceite os Termos e a Política de Privacidade" }) }),
  })
  .superRefine((v, ctx) => {
    const missing = passwordErrors(v.password);
    if (missing.length) ctx.addIssue({ code: "custom", path: ["password"], message: `Falta: ${missing.join(", ").toLowerCase()}` });
    if (v.password !== v.confirmPassword)
      ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "As senhas não são iguais" });
  });

export async function register(_: FormState, formData: FormData): Promise<FormState> {
  const ip = await clientIp();
  if (!(await rateLimit(`register:${ip}`, 10, 60 * 60_000)).ok)
    return { message: "Muitas tentativas. Aguarde um pouco e tente de novo." };

  // Devolve o que foi digitado (menos senhas): o React limpa o formulário depois da ação.
  const values = Object.fromEntries(["name", "email", "phone"].map((k) => [k, String(formData.get(k) ?? "")]));
  values.acceptTerms = formData.get("acceptTerms") === "on" ? "on" : "";
  const parsed = registerSchema.safeParse(Object.fromEntries(formData));
  // Todos os erros de todos os campos voltam de uma vez.
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors, values };
  const { name, email, phone, password } = parsed.data;

  const errors: Record<string, string[]> = {};
  const [byEmail, byPhone] = await Promise.all([
    db.user.findUnique({ where: { email }, select: { id: true } }),
    db.user.findUnique({ where: { phone }, select: { id: true } }),
  ]);
  if (byEmail) errors.email = ["Este e-mail já está cadastrado"];
  if (byPhone) errors.phone = ["Este telefone já está cadastrado"];
  if (Object.keys(errors).length) return { errors, values };

  const h = await headers();
  const user = await db.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { name, email, phone, passwordHash: await hashPassword(password) } });
    // Prova do aceite (versão, data, IP e navegador), gravada junto com a conta.
    await recordConsent(tx, u.id, ["terms", "privacy"], { ip, userAgent: h.get("user-agent") });
    return u;
  });
  await audit({ action: "user.create", resourceType: "User", resourceId: user.id, actorId: user.id });
  // Falha no e-mail não impede o cadastro: a pessoa pode pedir outro link pelo aviso do painel.
  await sendVerificationEmail(user).catch((e) => console.error("[cadastro] falha ao enfileirar confirmação", e));

  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

// Mensagem única para e-mail inexistente e senha errada: não revela se a conta existe.
const GENERIC = "E-mail ou senha incorretos";

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { message: GENERIC };
  const { email, password } = parsed.data;

  const ip = await clientIp();
  if (!(await rateLimit(`login:${ip}:${email}`, 8, 15 * 60_000)).ok)
    return { message: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };

  const user = await db.user.findUnique({ where: { email } });

  if (user?.lockedUntil && user.lockedUntil > new Date())
    return { message: "Conta temporariamente bloqueada. Tente novamente em alguns minutos." };

  const ok = await verifyPassword(password, user && !user.deletedAt ? user.passwordHash : null);
  if (!user || !ok) {
    if (user) {
      const failed = user.failedLogins + 1;
      await db.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed >= MAX_FAILED ? 0 : failed,
          lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
    }
    return { message: GENERIC };
  }

  await db.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  await createSession(user.id);
  redirect(safeNext(formData.get("next")));
}

export async function logout() {
  await destroySession();
  redirect("/entrar");
}
