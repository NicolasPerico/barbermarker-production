"use server";

import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/lib/form-state";
import { parseMoneyToCents } from "@/lib/money";
import { MAX_ITEMS, MAX_PAYMENTS, MAX_QTY, PAYMENT_METHODS } from "@/lib/sales/totals";
import { requireTenantWrite } from "@/lib/tenant/guard";
import { cancelPendingSale, createSale, finalizeSale, refundSale, type FinalizeInput } from "@/server/sales";

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");

const finalizeSchema = z.object({
  discount: z.string().max(20),
  surcharge: z.string().max(20),
  payments: z.array(z.object({ method: z.enum(PAYMENT_METHODS), amount: z.string().max(20) })).max(MAX_PAYMENTS),
});

const createSchema = z.object({
  professionalId: z.string().max(40),
  appointmentId: z.string().max(40).nullable(),
  items: z
    .array(z.object({ kind: z.enum(["service", "product"]), id: z.string().max(40), quantity: z.number().int().min(1).max(MAX_QTY) }))
    .min(1, "Adicione pelo menos um item")
    .max(MAX_ITEMS),
  finalize: finalizeSchema.nullable(),
});

/** Valores em reais (texto) → centavos. Campo vazio vale zero. */
function toFinalize(f: z.infer<typeof finalizeSchema>): FinalizeInput | string {
  const money = (v: string) => (v.trim() ? parseMoneyToCents(v) : 0);
  const discountCents = money(f.discount);
  const surchargeCents = money(f.surcharge);
  if (discountCents === null) return "Desconto inválido.";
  if (surchargeCents === null) return "Acréscimo inválido.";
  const payments: FinalizeInput["payments"] = [];
  for (const p of f.payments) {
    const amountCents = money(p.amount);
    if (amountCents === null) return "Valor de pagamento inválido.";
    payments.push({ method: p.method, amountCents });
  }
  return { discountCents, surchargeCents, payments };
}

function readJson(fd: FormData): unknown {
  try {
    return JSON.parse(String(fd.get("payload") ?? ""));
  } catch {
    return null;
  }
}

export async function createSaleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "sales.create");
  const parsed = createSchema.safeParse(readJson(formData));
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Dados da venda inválidos." };
  const d = parsed.data;

  const canFinalize = t.can("sales.finalize");
  if (d.finalize && !canFinalize) return { message: "Você não pode finalizar vendas: registre como pendente." };

  // Quem finaliza vendas escolhe o profissional; os demais só registram em nome próprio.
  const allowedProfessionalId = canFinalize ? null : (t.membership?.id ?? null);
  if (!canFinalize && !allowedProfessionalId) notFound();

  let finalize: FinalizeInput | null = null;
  if (d.finalize) {
    const f = toFinalize(d.finalize);
    if (typeof f === "string") return { message: f };
    finalize = f;
  }

  const r = await createSale({
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    professionalId: d.professionalId,
    allowedProfessionalId,
    appointmentId: d.appointmentId,
    items: d.items,
    finalize,
  });
  if (!r.ok) return { message: r.error };

  revalidatePath(`/b/${slug}/vendas`);
  revalidatePath(`/b/${slug}/produtos`);
  redirect(`/b/${slug}/vendas/${r.id}`);
}

export async function finalizeSaleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "sales.finalize");
  const saleId = String(formData.get("saleId") ?? "");
  const parsed = finalizeSchema.safeParse(readJson(formData));
  if (!parsed.success) return { message: "Dados de pagamento inválidos." };
  const f = toFinalize(parsed.data);
  if (typeof f === "string") return { message: f };

  const r = await finalizeSale({ saleId, barbershopId: t.barbershopId, actorId: t.user.id, finalize: f });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/vendas`);
  revalidatePath(`/b/${slug}/produtos`);
  redirect(`/b/${slug}/vendas/${saleId}`);
}

export async function cancelSaleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug);
  if (!t.can("sales.create") && !t.can("sales.finalize")) notFound();
  const saleId = String(formData.get("saleId") ?? "");
  // Quem finaliza cancela qualquer pendente; quem só registra cancela as que criou.
  const r = await cancelPendingSale({
    saleId,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    onlyCreatorId: t.can("sales.finalize") ? null : t.user.id,
  });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/vendas`);
  redirect(`/b/${slug}/vendas/${saleId}`);
}

export async function refundSaleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "sales.finalize");
  const saleId = String(formData.get("saleId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 200);
  const r = await refundSale({ saleId, barbershopId: t.barbershopId, actorId: t.user.id, reason });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/vendas`);
  revalidatePath(`/b/${slug}/produtos`);
  redirect(`/b/${slug}/vendas/${saleId}`);
}
