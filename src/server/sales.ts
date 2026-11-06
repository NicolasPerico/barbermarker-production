import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { formatBRL } from "@/lib/money";
import {
  MAX_ITEMS,
  TOTALS_ERRORS,
  checkPayments,
  computeTotals,
  type PaymentMethod,
} from "@/lib/sales/totals";
import { notifyLowStock } from "./stock";

type Tx = Prisma.TransactionClient;
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Erro de regra de negócio lançado dentro da transação: desfaz tudo e vira mensagem para a tela. */
class SaleError extends Error {}

export type SaleItemInput = { kind: "service" | "product"; id: string; quantity: number };
export type FinalizeInput = { discountCents: number; surchargeCents: number; payments: { method: PaymentMethod; amountCents: number }[] };

const SALES_CATEGORY = "Vendas";
// Uma venda com muitos produtos faz dezenas de consultas; o padrão de 5 s do Prisma pode não bastar.
const TX_OPTIONS = { timeout: 15_000, maxWait: 10_000 };

async function notifyOwners(tx: Tx, barbershopId: string, except: string, n: { event: string; title: string; body: string; dedupeKey: string }) {
  const owners = await tx.membership.findMany({
    where: { barbershopId, role: "OWNER", status: "ACTIVE", userId: { not: except } },
    select: { userId: true },
  });
  if (owners.length)
    await tx.notification.createMany({
      data: owners.map((o) => ({ ...n, userId: o.userId, barbershopId, channel: "IN_APP" as const })),
      skipDuplicates: true,
    });
}

/**
 * Finaliza dentro de uma transação já aberta. Ordem importa:
 * 1. "claim" atômico (PENDING → COMPLETED com finalizedAt nulo): a segunda finalização encontra 0 linhas e para;
 * 2. baixa de estoque condicional (só baixa se houver saldo), por produto;
 * 3. pagamentos, lançamento no financeiro, auditoria.
 * Qualquer SaleError desfaz a transação inteira, inclusive o claim.
 */
async function finalizeInTx(tx: Tx, saleId: string, barbershopId: string, f: FinalizeInput, actorId: string) {
  const sale = await tx.sale.findFirst({
    where: { id: saleId, barbershopId },
    include: { items: { include: { product: { select: { name: true } } } } },
  });
  if (!sale) throw new SaleError("Venda não encontrada.");

  const totals = computeTotals(
    sale.items.map((i) => ({ unitPriceCents: i.unitPriceCents, quantity: i.quantity })),
    f.discountCents,
    f.surchargeCents,
  );
  if (!totals.ok) throw new SaleError(TOTALS_ERRORS[totals.code]);
  const payErr = checkPayments(totals.totalCents, f.payments);
  if (payErr) throw new SaleError(TOTALS_ERRORS[payErr]);

  const now = new Date();
  const claim = await tx.sale.updateMany({
    where: { id: saleId, barbershopId, status: "PENDING", finalizedAt: null },
    data: {
      status: "COMPLETED",
      finalizedAt: now,
      finalizedById: actorId,
      discountCents: f.discountCents,
      surchargeCents: f.surchargeCents,
      totalCents: totals.totalCents,
    },
  });
  if (claim.count !== 1) throw new SaleError("Esta venda já foi finalizada ou cancelada.");

  const touched: string[] = [];
  for (const item of sale.items) {
    if (!item.productId) continue;
    const dec = await tx.product.updateMany({
      where: { id: item.productId, barbershopId, stockQuantity: { gte: item.quantity } },
      data: { stockQuantity: { decrement: item.quantity } },
    });
    if (dec.count !== 1) throw new SaleError(`Estoque insuficiente de ${item.product?.name ?? "um produto"}. Ajuste o estoque ou a venda.`);
    await tx.stockMovement.create({
      data: { barbershopId, productId: item.productId, type: "SALE", quantity: -item.quantity, actorId, saleId },
    });
    touched.push(item.productId);
  }

  if (f.payments.length) {
    await tx.salePayment.createMany({ data: f.payments.map((p) => ({ saleId, method: p.method, amountCents: p.amountCents })) });
  }

  if (totals.totalCents > 0) {
    const category = await tx.financialCategory.upsert({
      where: { barbershopId_name_type: { barbershopId, name: SALES_CATEGORY, type: "INCOME" } },
      update: {},
      create: { barbershopId, name: SALES_CATEGORY, type: "INCOME" },
    });
    // Venda finalizada = receita recebida (caixa). Uma forma só vira o método do lançamento; várias ficam no detalhe da venda.
    await tx.financialEntry.create({
      data: {
        barbershopId,
        categoryId: category.id,
        type: "INCOME",
        status: "PAID",
        description: `Venda #${saleId.slice(-6).toUpperCase()}`,
        amountCents: totals.totalCents,
        method: f.payments.length === 1 ? f.payments[0].method : null,
        dueDate: now,
        paidAt: now,
        saleId,
        createdById: actorId,
      },
    });
  }

  if (touched.length) {
    const products = await tx.product.findMany({
      where: { id: { in: touched } },
      select: { id: true, name: true, stockQuantity: true, minStock: true },
    });
    await notifyLowStock(tx, barbershopId, products);
  }

  await tx.auditLog.create({
    data: {
      barbershopId,
      actorId,
      action: "sale.finalize",
      resourceType: "Sale",
      resourceId: saleId,
      after: {
        totalCents: totals.totalCents,
        discountCents: f.discountCents,
        surchargeCents: f.surchargeCents,
        payments: f.payments,
      },
    },
  });

  if (sale.createdById !== actorId) {
    await tx.notification.createMany({
      data: [
        {
          userId: sale.createdById,
          barbershopId,
          channel: "IN_APP",
          event: "sale.finalized",
          title: "Venda finalizada",
          body: `Sua venda de ${formatBRL(totals.totalCents)} foi conferida e finalizada.`,
          dedupeKey: `sale:${saleId}:finalized`,
        },
      ],
      skipDuplicates: true,
    });
  }
}

/**
 * Registra uma venda. Preços vêm sempre do banco (nunca do navegador).
 * allowedProfessionalId: quem não pode escolher o profissional só registra vendas em nome próprio.
 * finalize: quando presente (exige sales.finalize, checado na ação), cria e finaliza na mesma transação.
 */
export async function createSale(i: {
  barbershopId: string;
  actorId: string;
  professionalId: string;
  allowedProfessionalId: string | null;
  appointmentId: string | null;
  items: SaleItemInput[];
  finalize: FinalizeInput | null;
}): Promise<Result<{ id: string; finalized: boolean }>> {
  if (i.items.length === 0) return { ok: false, error: TOTALS_ERRORS.empty };
  if (i.items.length > MAX_ITEMS) return { ok: false, error: `Use no máximo ${MAX_ITEMS} itens por venda.` };

  // Junta linhas repetidas do mesmo item.
  const merged = new Map<string, SaleItemInput>();
  for (const it of i.items) {
    const k = `${it.kind}:${it.id}`;
    const prev = merged.get(k);
    merged.set(k, prev ? { ...prev, quantity: prev.quantity + it.quantity } : { ...it });
  }
  const items = [...merged.values()];

  let professionalId = i.professionalId;
  let clientId: string | null = null;
  let appointment: { id: string; serviceId: string; priceCentsSnapshot: number } | null = null;

  if (i.appointmentId) {
    const appt = await db.appointment.findFirst({
      where: { id: i.appointmentId, barbershopId: i.barbershopId },
      include: { sale: { select: { id: true } } },
    });
    if (!appt) return { ok: false, error: "Atendimento não encontrado." };
    if (appt.status !== "COMPLETED") return { ok: false, error: "Só dá para registrar venda de um atendimento concluído." };
    if (appt.sale) return { ok: false, error: "Este atendimento já tem uma venda registrada." };
    // A venda de um atendimento é sempre do profissional que atendeu.
    professionalId = appt.professionalId;
    clientId = appt.clientId;
    appointment = { id: appt.id, serviceId: appt.serviceId, priceCentsSnapshot: appt.priceCentsSnapshot };
  }

  if (i.allowedProfessionalId !== null && professionalId !== i.allowedProfessionalId)
    return { ok: false, error: "Você só pode registrar vendas dos seus próprios atendimentos." };
  if (appointment && !items.some((x) => x.kind === "service" && x.id === appointment!.serviceId))
    return { ok: false, error: "A venda de um atendimento precisa incluir o serviço realizado." };

  // Profissional de um atendimento já feito pode ter saído da equipe depois; a venda continua sendo dele.
  const pro = await db.membership.findFirst({
    where: { id: professionalId, barbershopId: i.barbershopId, ...(!appointment && { status: "ACTIVE" as const }) },
    select: { id: true },
  });
  if (!pro) return { ok: false, error: "Profissional inválido." };

  const serviceIds = items.filter((x) => x.kind === "service").map((x) => x.id);
  const productIds = items.filter((x) => x.kind === "product").map((x) => x.id);
  const [services, products] = await Promise.all([
    db.service.findMany({
      // Serviço inativo só é aceito se for o do próprio atendimento.
      where: { id: { in: serviceIds }, barbershopId: i.barbershopId, OR: [{ active: true }, { id: appointment?.serviceId ?? "-" }] },
      select: { id: true, name: true, priceCents: true },
    }),
    db.product.findMany({
      where: { id: { in: productIds }, barbershopId: i.barbershopId, active: true },
      select: { id: true, name: true, priceCents: true, costCents: true },
    }),
  ]);
  if (services.length !== new Set(serviceIds).size || products.length !== new Set(productIds).size)
    return { ok: false, error: "Algum item não está mais disponível. Recarregue a página." };

  const lines = items.map((it) => {
    if (it.kind === "service") {
      const s = services.find((x) => x.id === it.id)!;
      // Serviço do atendimento usa o preço do momento do agendamento.
      const price = appointment && s.id === appointment.serviceId ? appointment.priceCentsSnapshot : s.priceCents;
      return { serviceId: s.id, productId: null, description: s.name, quantity: it.quantity, unitPriceCents: price, unitCostCents: 0 };
    }
    const p = products.find((x) => x.id === it.id)!;
    return { serviceId: null, productId: p.id, description: p.name, quantity: it.quantity, unitPriceCents: p.priceCents, unitCostCents: p.costCents };
  });

  const totals = computeTotals(lines, 0, 0);
  if (!totals.ok) return { ok: false, error: TOTALS_ERRORS[totals.code] };

  try {
    const id = await db.$transaction(async (tx) => {
      const sale = await tx.sale.create({
        data: {
          barbershopId: i.barbershopId,
          appointmentId: appointment?.id ?? null,
          professionalId,
          clientId,
          status: "PENDING",
          subtotalCents: totals.subtotalCents,
          totalCents: totals.totalCents,
          createdById: i.actorId,
          items: { create: lines.map((l) => ({ ...l, totalCents: l.unitPriceCents * l.quantity })) },
        },
      });
      await tx.auditLog.create({
        data: {
          barbershopId: i.barbershopId,
          actorId: i.actorId,
          action: "sale.create",
          resourceType: "Sale",
          resourceId: sale.id,
          after: { professionalId, appointmentId: appointment?.id ?? null, subtotalCents: totals.subtotalCents, items: lines },
        },
      });

      if (i.finalize) {
        await finalizeInTx(tx, sale.id, i.barbershopId, i.finalize, i.actorId);
      } else {
        await notifyOwners(tx, i.barbershopId, i.actorId, {
          event: "sale.pending",
          title: "Venda para conferir",
          body: `Venda de ${formatBRL(totals.subtotalCents)} aguardando finalização.`,
          dedupeKey: `sale:${sale.id}:pending`,
        });
      }
      return sale.id;
    }, TX_OPTIONS);
    return { ok: true, id, finalized: !!i.finalize };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    if (isUniqueViolation(e)) return { ok: false, error: "Este atendimento já tem uma venda registrada." };
    throw e;
  }
}

export async function finalizeSale(i: { saleId: string; barbershopId: string; actorId: string; finalize: FinalizeInput }): Promise<Result> {
  try {
    await db.$transaction((tx) => finalizeInTx(tx, i.saleId, i.barbershopId, i.finalize, i.actorId), TX_OPTIONS);
    return { ok: true };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Cancela uma venda pendente. onlyCreatorId: quem só registra vendas cancela apenas as próprias. */
export async function cancelPendingSale(i: { saleId: string; barbershopId: string; actorId: string; onlyCreatorId: string | null }): Promise<Result> {
  const where = {
    id: i.saleId,
    barbershopId: i.barbershopId,
    status: "PENDING" as const,
    ...(i.onlyCreatorId !== null && { createdById: i.onlyCreatorId }),
  };
  const before = await db.sale.findFirst({ where, select: { appointmentId: true } });
  // Desvincula o atendimento (appointmentId é único): assim ele pode receber uma venda corrigida.
  const upd = await db.sale.updateMany({ where, data: { status: "CANCELED", appointmentId: null } });
  if (upd.count !== 1) return { ok: false, error: "Esta venda não está mais pendente." };
  await db.auditLog.create({
    data: {
      barbershopId: i.barbershopId,
      actorId: i.actorId,
      action: "sale.cancel",
      resourceType: "Sale",
      resourceId: i.saleId,
      before: { status: "PENDING", appointmentId: before?.appointmentId ?? null },
      after: { status: "CANCELED" },
    },
  });
  return { ok: true };
}

/** Estorno de venda finalizada: devolve os produtos ao estoque e cancela o lançamento financeiro. */
export async function refundSale(i: { saleId: string; barbershopId: string; actorId: string; reason: string }): Promise<Result> {
  if (!i.reason.trim()) return { ok: false, error: "Informe o motivo do estorno." };
  try {
    await db.$transaction(async (tx) => {
      const prev = await tx.sale.findFirst({ where: { id: i.saleId, barbershopId: i.barbershopId }, select: { appointmentId: true } });
      const claim = await tx.sale.updateMany({
        where: { id: i.saleId, barbershopId: i.barbershopId, status: "COMPLETED" },
        data: { status: "CANCELED", appointmentId: null },
      });
      if (claim.count !== 1) throw new SaleError("Esta venda não está finalizada ou já foi estornada.");

      const items = await tx.saleItem.findMany({ where: { saleId: i.saleId, productId: { not: null } } });
      for (const it of items) {
        await tx.product.update({ where: { id: it.productId! }, data: { stockQuantity: { increment: it.quantity } } });
        await tx.stockMovement.create({
          data: {
            barbershopId: i.barbershopId,
            productId: it.productId!,
            type: "RETURN",
            quantity: it.quantity,
            reason: `Estorno da venda: ${i.reason}`,
            actorId: i.actorId,
            saleId: i.saleId,
          },
        });
      }
      await tx.financialEntry.updateMany({ where: { saleId: i.saleId, barbershopId: i.barbershopId }, data: { status: "CANCELED" } });
      await tx.auditLog.create({
        data: {
          barbershopId: i.barbershopId,
          actorId: i.actorId,
          action: "sale.refund",
          resourceType: "Sale",
          resourceId: i.saleId,
          before: { status: "COMPLETED", appointmentId: prev?.appointmentId ?? null },
          after: { status: "CANCELED", reason: i.reason },
        },
      });
    });
    return { ok: true };
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    throw e;
  }
}
