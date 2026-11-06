"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import type { ActionState } from "@/lib/form-state";
import { parseMoneyToCents } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/sales/totals";
import { requireTenantWrite } from "@/lib/tenant/guard";
import { cancelEntry, createEntry, payEntry } from "@/server/finance";

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");
const methodSchema = z
  .union([z.enum(PAYMENT_METHODS), z.literal("")])
  .optional()
  .transform((v) => (v ? v : null));

const entrySchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  description: z.string().trim().min(2, "Informe uma descrição").max(140),
  amount: z.string().max(20),
  categoryId: z.string().max(40).optional(),
  dueDate: z.string().max(10),
  paid: z.string().optional(),
  paidDate: z.string().max(10).optional(),
  method: methodSchema,
});

export async function createEntryAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "finance.manage");
  const parsed = entrySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const d = parsed.data;

  const amountCents = parseMoneyToCents(d.amount);
  if (amountCents === null) return { errors: { amount: ["Informe um valor válido, como 1.200,00"] } };

  const r = await createEntry({
    barbershopId: t.barbershopId,
    timezone: t.shop.timezone,
    actorId: t.user.id,
    type: d.type,
    description: d.description,
    amountCents,
    categoryId: d.categoryId || null,
    dueDate: d.dueDate,
    paidDate: d.paid ? d.paidDate || d.dueDate : null,
    method: d.method,
  });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/financeiro`);
  return { ok: true, message: d.paid ? "Lançamento registrado como pago." : "Conta registrada. Ela aparece em contas a pagar/receber." };
}

const paySchema = z.object({ entryId: z.string().min(1).max(40), paidDate: z.string().max(10), method: methodSchema });

export async function payEntryAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "finance.manage");
  const parsed = paySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { message: "Dados inválidos." };
  const r = await payEntry({
    entryId: parsed.data.entryId,
    barbershopId: t.barbershopId,
    timezone: t.shop.timezone,
    actorId: t.user.id,
    paidDate: parsed.data.paidDate,
    method: parsed.data.method,
  });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/financeiro`);
  return { ok: true, message: "Baixa registrada." };
}

export async function cancelEntryAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "finance.manage");
  const r = await cancelEntry({ entryId: String(formData.get("entryId") ?? ""), barbershopId: t.barbershopId, actorId: t.user.id });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/financeiro`);
  return { ok: true, message: "Lançamento cancelado." };
}

const categorySchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da categoria").max(40),
  type: z.enum(["INCOME", "EXPENSE"]),
});

export async function createCategoryAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "finance.manage");
  const parsed = categorySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  try {
    const c = await db.financialCategory.create({ data: { ...parsed.data, barbershopId: t.barbershopId } });
    await audit({
      action: "finance.category.create",
      resourceType: "FinancialCategory",
      resourceId: c.id,
      barbershopId: t.barbershopId,
      actorId: t.user.id,
      after: parsed.data,
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { errors: { name: ["Essa categoria já existe"] } };
    throw e;
  }
  revalidatePath(`/b/${slug}/financeiro`);
  return { ok: true, message: "Categoria criada." };
}
