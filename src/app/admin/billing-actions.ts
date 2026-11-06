"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { FEATURE_CODES } from "@/lib/billing/features";
import { isUniqueViolation } from "@/lib/db-errors";
import type { ActionState } from "@/lib/form-state";
import { parseMoneyToCents as parseBRL } from "@/lib/money";
import { changePlan, extendTrial, registerPayment, setCanceled } from "@/server/billing";
import { cancelOwnSubscription, syncOne } from "@/server/payments/subscriptions";

const id = z.string().min(1);
const shopPath = (shopId: string) => `/admin/barbearias/${shopId}`;

// ───────────── Assinatura de uma barbearia ─────────────

export async function changePlanAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const shopId = id.parse(formData.get("barbershopId"));
  const r = await changePlan(shopId, String(formData.get("planId") ?? ""), admin.id);
  if (!r.ok) return { message: r.error };
  revalidatePath(shopPath(shopId));
  return {
    ok: true,
    message: r.warnings.length
      ? `Plano trocado. Acima do novo limite (nada foi apagado, só não dá para cadastrar mais): ${r.warnings.join("; ")}.`
      : "Plano trocado.",
  };
}

const paymentSchema = z.object({
  barbershopId: id,
  months: z.coerce.number().int().min(1, "Mínimo 1 mês").max(24, "Máximo 24 meses"),
  amount: z.string(),
  method: z.enum(["CASH", "PIX", "DEBIT_CARD", "CREDIT_CARD", "OTHER"]),
  reference: z.string().trim().max(120).optional(),
});

export async function registerPaymentAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const parsed = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const amountCents = parseBRL(parsed.data.amount);
  if (amountCents === null || amountCents < 0) return { errors: { amount: ["Informe o valor recebido"] } };

  const r = await registerPayment({ ...parsed.data, amountCents, actorId: admin.id });
  revalidatePath(shopPath(parsed.data.barbershopId));
  return { ok: true, message: `Pagamento registrado. Assinatura válida até ${r.periodEnd.toLocaleDateString("pt-BR", { timeZone: "UTC" })}.` };
}

export async function extendTrialAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const shopId = id.parse(formData.get("barbershopId"));
  const days = z.coerce.number().int().min(1).max(90).safeParse(formData.get("days"));
  if (!days.success) return { errors: { days: ["De 1 a 90 dias"] } };
  const r = await extendTrial(shopId, days.data, admin.id);
  if (!r.ok) return { message: r.error };
  revalidatePath(shopPath(shopId));
  return { ok: true, message: `Teste estendido em ${days.data} dia(s).` };
}

export async function setCanceledAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const shopId = id.parse(formData.get("barbershopId"));
  // Cancelar pela administração também para a cobrança no gateway.
  if (formData.get("cancel") === "1") await cancelOwnSubscription(shopId, admin.id, "admin");
  await setCanceled(shopId, formData.get("cancel") === "1", admin.id);
  revalidatePath(shopPath(shopId));
}

export async function syncGatewayAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePlatformAdmin();
  const shopId = id.parse(formData.get("barbershopId"));
  const r = await syncOne(shopId);
  revalidatePath(shopPath(shopId));
  return r.ok ? { ok: true, message: `${r.count} fatura(s) conferidas no gateway.` } : { message: r.error };
}

// ───────────── Planos ─────────────

const optionalLimit = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null; // vazio = ilimitado
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 1_000_000) {
      ctx.addIssue({ code: "custom", message: "Limite inteiro a partir de 1 (vazio = ilimitado)" });
      return z.NEVER;
    }
    return n;
  });

const planSchema = z.object({
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,30}$/, "Código: letras minúsculas, números e hífen"),
  name: z.string().trim().min(2, "Informe o nome").max(60),
  description: z.string().trim().max(200).optional(),
  price: z.string(),
  maxProfessionals: optionalLimit,
  maxAppointmentsPerMonth: optionalLimit,
  maxProducts: optionalLimit,
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

function readPlan(formData: FormData) {
  const parsed = planSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false as const, state: { errors: parsed.error.flatten().fieldErrors } };
  const priceCents = parseBRL(parsed.data.price);
  if (priceCents === null || priceCents < 0) return { ok: false as const, state: { errors: { price: ["Informe o preço mensal"] } } };
  // Recursos: só os do catálogo; código inventado é descartado.
  const features = formData.getAll("features").map(String).filter((f) => FEATURE_CODES.has(f));
  const { price: _price, ...rest } = parsed.data;
  return {
    ok: true as const,
    data: {
      ...rest,
      description: rest.description || null,
      priceCents,
      features: [...new Set(features)],
      active: formData.get("active") === "on",
      isDefault: formData.get("isDefault") === "on",
    },
  };
}

export async function savePlanAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const r = readPlan(formData);
  if (!r.ok) return r.state;
  const planId = String(formData.get("planId") ?? "");
  if (r.data.isDefault && !r.data.active) return { message: "O plano padrão precisa estar ativo." };

  try {
    const saved = await db.$transaction(async (tx) => {
      const before = planId ? await tx.plan.findUnique({ where: { id: planId } }) : null;
      if (planId && !before) return null;
      if (before?.isDefault && !r.data.isDefault) {
        const others = await tx.plan.count({ where: { isDefault: true, id: { not: planId } } });
        if (!others) throw new NoDefault();
      }
      // Só um plano padrão por vez.
      if (r.data.isDefault) await tx.plan.updateMany({ where: { isDefault: true, ...(planId && { id: { not: planId } }) }, data: { isDefault: false } });
      const plan = planId ? await tx.plan.update({ where: { id: planId }, data: r.data }) : await tx.plan.create({ data: r.data });
      return { plan, before };
    });
    if (!saved) return { message: "Plano não encontrado." };
    await audit({
      action: planId ? "plan.update" : "plan.create",
      resourceType: "Plan",
      resourceId: saved.plan.id,
      actorId: admin.id,
      before: saved.before ? JSON.parse(JSON.stringify(saved.before)) : undefined,
      after: JSON.parse(JSON.stringify(r.data)),
    });
    revalidatePath("/admin/planos");
    return { ok: true, message: planId ? "Plano salvo. Assinaturas atuais passam a seguir os novos limites." : "Plano criado." };
  } catch (e) {
    if (e instanceof NoDefault) return { message: "Marque outro plano como padrão antes de desmarcar este." };
    if (isUniqueViolation(e)) return { errors: { code: ["Já existe um plano com este código"] } };
    throw e;
  }
}

class NoDefault extends Error {}
