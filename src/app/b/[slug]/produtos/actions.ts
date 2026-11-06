"use server";

import { assertProductSlot, LIMIT_MESSAGES, PlanLimitError } from "@/server/billing";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import type { ActionState } from "@/lib/form-state";
import { parseMoneyToCents } from "@/lib/money";
import { MANUAL_MOVEMENTS, MAX_STOCK_QTY } from "@/lib/stock";
import { requireTenantWrite } from "@/lib/tenant/guard";
import { adjustStock } from "@/server/stock";

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");
const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const productSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do produto").max(100),
  internalCode: opt(40),
  barcode: opt(40),
  category: opt(40),
  unit: z.string().trim().min(1).max(10).default("un"),
  description: opt(500),
  cost: z.string().optional(),
  price: z.string(),
  minStock: z.coerce.number().int("O estoque mínimo precisa ser inteiro").min(0).max(MAX_STOCK_QTY),
});

function readProduct(fd: FormData) {
  const parsed = productSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false as const, state: { errors: parsed.error.flatten().fieldErrors } };
  const priceCents = parseMoneyToCents(parsed.data.price);
  const costCents = parsed.data.cost?.trim() ? parseMoneyToCents(parsed.data.cost) : 0;
  if (priceCents === null) return { ok: false as const, state: { errors: { price: ["Informe um preço de venda válido, como 39,90"] } } };
  if (costCents === null) return { ok: false as const, state: { errors: { cost: ["Informe um preço de custo válido ou deixe em branco"] } } };
  const { price: _p, cost: _c, ...rest } = parsed.data;
  return { ok: true as const, data: { ...rest, priceCents, costCents } };
}

export async function createProductAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "products.manage");
  const r = readProduct(formData);
  if (!r.ok) return r.state;

  // Estoque inicial é uma movimentação de entrada: só quem gerencia estoque pode informá-lo.
  const initial = Number(formData.get("initialQuantity") || 0);
  if (!Number.isInteger(initial) || initial < 0 || initial > MAX_STOCK_QTY)
    return { errors: { initialQuantity: ["Informe um estoque inicial inteiro, 0 ou mais"] } };
  const initialQty = t.can("stock.manage") ? initial : 0;

  try {
    const product = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"products:" + t.barbershopId}))`;
      await assertProductSlot(tx, t.barbershopId);
      const p = await tx.product.create({ data: { ...r.data, barbershopId: t.barbershopId, stockQuantity: initialQty } });
      if (initialQty > 0)
        await tx.stockMovement.create({
          data: { barbershopId: t.barbershopId, productId: p.id, type: "ENTRY", quantity: initialQty, reason: "Estoque inicial", actorId: t.user.id },
        });
      await tx.auditLog.create({
        data: {
          barbershopId: t.barbershopId,
          actorId: t.user.id,
          action: "product.create",
          resourceType: "Product",
          resourceId: p.id,
          after: { ...r.data, stockQuantity: initialQty },
        },
      });
      return p;
    });
    revalidatePath(`/b/${slug}/produtos`);
    return { ok: true, message: `Produto "${product.name}" cadastrado.` };
  } catch (e) {
    if (e instanceof PlanLimitError) return { message: LIMIT_MESSAGES.products };
    if (isUniqueViolation(e)) return { errors: { internalCode: ["Já existe um produto com esse código interno"] } };
    throw e;
  }
}

export async function saveProductAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "products.manage");
  const current = await db.product.findFirst({ where: { id: String(formData.get("productId") ?? ""), barbershopId: t.barbershopId } });
  if (!current) notFound();
  const r = readProduct(formData);
  if (!r.ok) return r.state;

  // A quantidade em estoque não é editável aqui: só muda por movimentação (rastreável).
  try {
    await db.product.update({ where: { id: current.id }, data: r.data });
  } catch (e) {
    if (isUniqueViolation(e)) return { errors: { internalCode: ["Já existe um produto com esse código interno"] } };
    throw e;
  }
  await audit({
    action: "product.update",
    resourceType: "Product",
    resourceId: current.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    before: { name: current.name, priceCents: current.priceCents, costCents: current.costCents, minStock: current.minStock },
    after: { name: r.data.name, priceCents: r.data.priceCents, costCents: r.data.costCents, minStock: r.data.minStock },
  });
  revalidatePath(`/b/${slug}/produtos`);
  return { ok: true, message: "Produto salvo." };
}

export async function toggleProductAction(formData: FormData) {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "products.manage");
  const p = await db.product.findFirst({
    where: { id: String(formData.get("productId") ?? ""), barbershopId: t.barbershopId },
    select: { id: true, active: true },
  });
  if (!p) return;
  await db.product.update({ where: { id: p.id }, data: { active: !p.active } });
  await audit({
    action: p.active ? "product.deactivate" : "product.activate",
    resourceType: "Product",
    resourceId: p.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
  });
  redirect(`/b/${slug}/produtos/${p.id}`);
}

const moveSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(MANUAL_MOVEMENTS),
  quantity: z.coerce.number({ invalid_type_error: "Informe a quantidade" }).int("A quantidade precisa ser inteira"),
  reason: z.string().trim().max(200).optional(),
});

export async function moveStockAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "stock.manage");
  const parsed = moveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const r = await adjustStock({
    barbershopId: t.barbershopId,
    productId: parsed.data.productId,
    type: parsed.data.type,
    quantity: parsed.data.quantity,
    reason: parsed.data.reason || null,
    actorId: t.user.id,
  });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}/produtos`);
  return { ok: true, message: `Movimentação registrada. Estoque agora: ${r.newQuantity}.` };
}
