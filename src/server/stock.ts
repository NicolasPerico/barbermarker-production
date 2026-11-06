import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { manualDelta, needsReason, type ManualMovement } from "@/lib/stock";

type Tx = Prisma.TransactionClient;

/**
 * Avisa os proprietários quando um produto chega ao estoque mínimo ou zera.
 * Uma notificação por produto por dia (dedupeKey), mesmo com várias vendas seguidas.
 */
export async function notifyLowStock(
  tx: Tx,
  barbershopId: string,
  products: { id: string; name: string; stockQuantity: number; minStock: number }[],
) {
  const low = products.filter((p) => p.stockQuantity <= p.minStock);
  if (!low.length) return;
  const owners = await tx.membership.findMany({
    where: { barbershopId, role: "OWNER", status: "ACTIVE" },
    select: { userId: true },
  });
  const day = new Date().toISOString().slice(0, 10);
  const rows = owners.flatMap((o) =>
    low.map((p) => ({
      userId: o.userId,
      barbershopId,
      channel: "IN_APP" as const,
      event: p.stockQuantity <= 0 ? "stock.out" : "stock.low",
      title: p.stockQuantity <= 0 ? "Produto sem estoque" : "Estoque baixo",
      body: `${p.name}: ${p.stockQuantity} em estoque (mínimo ${p.minStock}).`,
      dedupeKey: `stock:${p.id}:${day}`,
    })),
  );
  await tx.notification.createMany({ data: rows, skipDuplicates: true });
}

/**
 * Movimentação manual (entrada, saída, perda, devolução, ajuste por contagem).
 * A linha do produto é travada (FOR UPDATE) durante a transação: duas movimentações simultâneas
 * não leem o mesmo saldo, e o estoque nunca fica negativo.
 */
export async function adjustStock(i: {
  barbershopId: string;
  productId: string;
  type: ManualMovement;
  quantity: number;
  reason: string | null;
  actorId: string;
}): Promise<{ ok: true; newQuantity: number } | { ok: false; error: string }> {
  if (needsReason(i.type) && !i.reason) return { ok: false, error: "Informe o motivo desta movimentação." };

  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ stockQuantity: number; minStock: number; name: string }[]>`
      SELECT "stockQuantity", "minStock", "name" FROM "Product"
      WHERE "id" = ${i.productId} AND "barbershopId" = ${i.barbershopId}
      FOR UPDATE`;
    const product = rows[0];
    if (!product) return { ok: false as const, error: "Produto não encontrado." };

    const current = product.stockQuantity;
    const delta = manualDelta(i.type, i.quantity, current);
    if (delta === null)
      return {
        ok: false as const,
        error: i.type === "ADJUSTMENT" ? "Informe uma contagem válida (0 ou mais)." : `Quantidade inválida. O estoque atual é ${current}.`,
      };
    if (delta === 0) return { ok: false as const, error: "A contagem é igual ao estoque atual: nada a ajustar." };

    const newQuantity = current + delta;
    await tx.product.update({ where: { id: i.productId }, data: { stockQuantity: newQuantity } });
    await tx.stockMovement.create({
      data: { barbershopId: i.barbershopId, productId: i.productId, type: i.type, quantity: delta, reason: i.reason, actorId: i.actorId },
    });
    await tx.auditLog.create({
      data: {
        barbershopId: i.barbershopId,
        actorId: i.actorId,
        action: "stock.adjust",
        resourceType: "Product",
        resourceId: i.productId,
        before: { stockQuantity: current },
        after: { stockQuantity: newQuantity, type: i.type, reason: i.reason },
      },
    });
    if (delta < 0) {
      await notifyLowStock(tx, i.barbershopId, [{ id: i.productId, name: product.name, stockQuantity: newQuantity, minStock: product.minStock }]);
    }
    return { ok: true as const, newQuantity };
  });
}
