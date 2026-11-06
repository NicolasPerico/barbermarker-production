import type { FinancialEntryType, PaymentMethod } from "@prisma/client";
import { db } from "@/lib/db";
import { isValidDate, todayIn, zonedToUtc } from "@/lib/scheduling/time";

type Result = { ok: true } | { ok: false; error: string };

export const DEFAULT_CATEGORIES: { name: string; type: FinancialEntryType }[] = [
  { name: "Vendas", type: "INCOME" },
  { name: "Outras receitas", type: "INCOME" },
  { name: "Aluguel", type: "EXPENSE" },
  { name: "Produtos e fornecedores", type: "EXPENSE" },
  { name: "Salários e comissões", type: "EXPENSE" },
  { name: "Água, luz e internet", type: "EXPENSE" },
  { name: "Impostos e taxas", type: "EXPENSE" },
  { name: "Marketing", type: "EXPENSE" },
  { name: "Manutenção e equipamentos", type: "EXPENSE" },
  { name: "Outras despesas", type: "EXPENSE" },
];

/** Cria as categorias padrão na primeira visita ao financeiro (idempotente). */
export async function ensureDefaultCategories(barbershopId: string) {
  await db.financialCategory.createMany({
    data: DEFAULT_CATEGORIES.map((c) => ({ ...c, barbershopId })),
    skipDuplicates: true,
  });
}

/**
 * Data civil → instante. Datas sem hora (vencimento) ficam ao meio-dia local, longe da virada do dia,
 * e assim caem no dia certo em qualquer filtro por período. "Pago hoje" usa o instante atual.
 */
export function dateToInstant(date: string, tz: string, now = new Date()): Date {
  return date === todayIn(tz, now) ? now : zonedToUtc(date, "12:00", tz);
}

export async function createEntry(i: {
  barbershopId: string;
  timezone: string;
  actorId: string;
  type: FinancialEntryType;
  description: string;
  amountCents: number;
  categoryId: string | null;
  dueDate: string;
  paidDate: string | null;
  method: PaymentMethod | null;
}): Promise<Result> {
  if (!i.description.trim()) return { ok: false, error: "Informe uma descrição." };
  if (!Number.isInteger(i.amountCents) || i.amountCents <= 0 || i.amountCents > 100_000_000)
    return { ok: false, error: "Informe um valor maior que zero (até R$ 1.000.000,00)." };
  if (!isValidDate(i.dueDate)) return { ok: false, error: "Informe uma data de vencimento válida." };
  if (i.paidDate !== null && (!isValidDate(i.paidDate) || i.paidDate > todayIn(i.timezone)))
    return { ok: false, error: "A data de pagamento não pode ser no futuro." };

  if (i.categoryId) {
    // A categoria precisa ser desta barbearia e do mesmo tipo (receita com receita, despesa com despesa).
    const cat = await db.financialCategory.findFirst({ where: { id: i.categoryId, barbershopId: i.barbershopId, type: i.type } });
    if (!cat) return { ok: false, error: "Categoria inválida para este tipo de lançamento." };
  }

  const entry = await db.financialEntry.create({
    data: {
      barbershopId: i.barbershopId,
      type: i.type,
      status: i.paidDate ? "PAID" : "PLANNED",
      description: i.description.trim().slice(0, 140),
      amountCents: i.amountCents,
      categoryId: i.categoryId,
      method: i.paidDate ? i.method : null,
      dueDate: zonedToUtc(i.dueDate, "12:00", i.timezone),
      paidAt: i.paidDate ? dateToInstant(i.paidDate, i.timezone) : null,
      createdById: i.actorId,
    },
  });
  await db.auditLog.create({
    data: {
      barbershopId: i.barbershopId,
      actorId: i.actorId,
      action: "finance.entry.create",
      resourceType: "FinancialEntry",
      resourceId: entry.id,
      after: { type: i.type, amountCents: i.amountCents, description: entry.description, status: entry.status },
    },
  });
  return { ok: true };
}

/** Baixa uma conta a pagar/receber. Só muda se ainda estiver prevista (duas baixas simultâneas: a segunda para). */
export async function payEntry(i: {
  entryId: string;
  barbershopId: string;
  timezone: string;
  actorId: string;
  paidDate: string;
  method: PaymentMethod | null;
}): Promise<Result> {
  if (!isValidDate(i.paidDate) || i.paidDate > todayIn(i.timezone)) return { ok: false, error: "Informe uma data de pagamento até hoje." };
  const upd = await db.financialEntry.updateMany({
    where: { id: i.entryId, barbershopId: i.barbershopId, status: "PLANNED" },
    data: { status: "PAID", paidAt: dateToInstant(i.paidDate, i.timezone), method: i.method },
  });
  if (upd.count !== 1) return { ok: false, error: "Este lançamento já foi baixado ou cancelado." };
  await db.auditLog.create({
    data: {
      barbershopId: i.barbershopId,
      actorId: i.actorId,
      action: "finance.entry.pay",
      resourceType: "FinancialEntry",
      resourceId: i.entryId,
      after: { paidDate: i.paidDate, method: i.method },
    },
  });
  return { ok: true };
}

/** Cancela um lançamento manual. Receita de venda só sai pelo estorno da venda, para estoque e caixa não divergirem. */
export async function cancelEntry(i: { entryId: string; barbershopId: string; actorId: string }): Promise<Result> {
  const entry = await db.financialEntry.findFirst({ where: { id: i.entryId, barbershopId: i.barbershopId } });
  if (!entry) return { ok: false, error: "Lançamento não encontrado." };
  if (entry.saleId) return { ok: false, error: "Esta receita veio de uma venda: estorne a venda para cancelá-la." };
  const upd = await db.financialEntry.updateMany({
    where: { id: entry.id, status: { in: ["PLANNED", "PAID"] } },
    data: { status: "CANCELED" },
  });
  if (upd.count !== 1) return { ok: false, error: "Este lançamento já foi cancelado." };
  await db.auditLog.create({
    data: {
      barbershopId: i.barbershopId,
      actorId: i.actorId,
      action: "finance.entry.cancel",
      resourceType: "FinancialEntry",
      resourceId: entry.id,
      before: { status: entry.status, amountCents: entry.amountCents, description: entry.description },
    },
  });
  return { ok: true };
}
