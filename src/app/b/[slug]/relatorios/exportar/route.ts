import { db } from "@/lib/db";
import { centsCell, toCsv, type Cell } from "@/lib/csv";
import { STATUS_LABEL, SALE_STATUS_LABEL } from "@/lib/format";
import { periodRange, resolvePeriod } from "@/lib/period";
import type { PermissionCode } from "@/lib/permissions/catalog";
import { PAYMENT_LABEL } from "@/lib/sales/totals";
import { localDateOf, localTimeOf } from "@/lib/scheduling/time";
import { tenantOrNull } from "@/lib/tenant/guard";
import { clientsReport, productsReport, professionalsReport, servicesReport, type Scope } from "@/server/reports";

const MAX_ROWS = 20_000;

// Cada planilha exige a mesma permissão que a seção correspondente da tela.
const KINDS: Record<string, PermissionCode[]> = {
  lancamentos: ["finance.view"],
  vendas: ["finance.view"],
  profissionais: ["finance.view"],
  servicos: ["finance.view"],
  produtos: ["finance.view"],
  agendamentos: ["reports.view"],
  "clientes-inativos": ["reports.view"],
  estoque: ["reports.view", "stock.manage"],
};

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = new URL(req.url);
  const tipo = url.searchParams.get("tipo") ?? "";
  const needs = Object.hasOwn(KINDS, tipo) ? KINDS[tipo] : null;

  const t = await tenantOrNull(slug);
  // Mesma resposta para "não existe", "sem acesso" e "sem permissão": não revela nada.
  if (!t || !needs || !needs.some((p) => t.can(p))) return new Response("Não encontrado", { status: 404 });

  const tz = t.shop.timezone;
  const period = resolvePeriod(
    { periodo: url.searchParams.get("periodo") ?? undefined, de: url.searchParams.get("de") ?? undefined, ate: url.searchParams.get("ate") ?? undefined },
    tz,
  );
  const range = periodRange(period.from, period.to, tz);
  const profParam = url.searchParams.get("prof");
  const prof = profParam
    ? (await db.membership.findFirst({ where: { id: profParam, barbershopId: t.barbershopId }, select: { id: true } }))?.id
    : undefined;
  const scope: Scope = { barbershopId: t.barbershopId, tz, ...range, professionalId: prof };
  const day = (d: Date | null) => (d ? localDateOf(d, tz).split("-").reverse().join("/") : "");

  let header: string[] = [];
  let rows: Cell[][] = [];

  switch (tipo) {
    case "lancamentos": {
      const entries = await db.financialEntry.findMany({
        where: {
          barbershopId: t.barbershopId,
          OR: [
            { status: "PAID", paidAt: { gte: range.from, lt: range.to } },
            { status: { in: ["PLANNED", "CANCELED"] }, dueDate: { gte: range.from, lt: range.to } },
          ],
        },
        orderBy: { dueDate: "asc" },
        take: MAX_ROWS,
        include: { category: { select: { name: true } } },
      });
      const STATUS = { PLANNED: "Em aberto", PAID: "Pago", CANCELED: "Cancelado" } as const;
      header = ["Tipo", "Descrição", "Categoria", "Valor (R$)", "Situação", "Vencimento", "Pagamento", "Forma"];
      rows = entries.map((e) => [
        e.type === "INCOME" ? "Receita" : "Despesa",
        e.description,
        e.category?.name ?? "",
        centsCell(e.type === "INCOME" ? e.amountCents : -e.amountCents),
        STATUS[e.status],
        day(e.dueDate),
        day(e.paidAt),
        e.method ? PAYMENT_LABEL[e.method] : "",
      ]);
      break;
    }
    case "vendas": {
      const sales = await db.sale.findMany({
        where: { barbershopId: t.barbershopId, createdAt: { gte: range.from, lt: range.to }, ...(prof && { professionalId: prof }) },
        orderBy: { createdAt: "asc" },
        take: MAX_ROWS,
        include: {
          items: { select: { description: true, quantity: true } },
          payments: { select: { method: true, amountCents: true } },
          professional: { select: { displayName: true, user: { select: { name: true } } } },
        },
      });
      header = ["Venda", "Criada em", "Finalizada em", "Situação", "Profissional", "Itens", "Subtotal (R$)", "Desconto (R$)", "Acréscimo (R$)", "Total (R$)", "Pagamentos"];
      rows = sales.map((s) => [
        s.id.slice(-6).toUpperCase(),
        `${day(s.createdAt)} ${localTimeOf(s.createdAt, tz)}`,
        s.finalizedAt ? `${day(s.finalizedAt)} ${localTimeOf(s.finalizedAt, tz)}` : "",
        SALE_STATUS_LABEL[s.status],
        s.professional.displayName ?? s.professional.user.name,
        s.items.map((i) => `${i.quantity}x ${i.description}`).join(", "),
        centsCell(s.subtotalCents),
        centsCell(s.discountCents),
        centsCell(s.surchargeCents),
        centsCell(s.totalCents),
        s.payments.map((p) => `${PAYMENT_LABEL[p.method]} ${centsCell(p.amountCents)}`).join(", "),
      ]);
      break;
    }
    case "profissionais": {
      const r = await professionalsReport({ ...scope, professionalId: undefined });
      header = ["Profissional", "Atendimentos concluídos", "Vendas finalizadas", "Faturamento (R$)"];
      rows = r.map((p) => [p.name, p.appointments, p.sales, centsCell(p.revenueCents)]);
      break;
    }
    case "servicos": {
      const r = await servicesReport(scope);
      header = ["Serviço", "Atendimentos concluídos", "Valor vendido (R$)"];
      rows = r.map((s) => [s.name, s.count, centsCell(s.revenueCents)]);
      break;
    }
    case "produtos": {
      const r = await productsReport(scope, 500);
      header = ["Produto", "Quantidade vendida", "Valor vendido (R$)", "Em estoque"];
      rows = r.map((p) => [p.name, p.quantity, centsCell(p.revenueCents), p.stock]);
      break;
    }
    case "agendamentos": {
      const appts = await db.appointment.findMany({
        where: { barbershopId: t.barbershopId, startsAt: { gte: range.from, lt: range.to }, ...(prof && { professionalId: prof }) },
        orderBy: { startsAt: "asc" },
        take: MAX_ROWS,
        include: {
          client: { select: { name: true } },
          service: { select: { name: true } },
          professional: { select: { displayName: true, user: { select: { name: true } } } },
        },
      });
      header = ["Data", "Hora", "Cliente", "Serviço", "Profissional", "Duração (min)", "Situação"];
      rows = appts.map((a) => [
        day(a.startsAt),
        localTimeOf(a.startsAt, tz),
        a.client.name,
        a.service.name,
        a.professional.displayName ?? a.professional.user.name,
        a.durationSnapshot,
        STATUS_LABEL[a.status],
      ]);
      break;
    }
    case "clientes-inativos": {
      const r = await clientsReport(scope, new Date(), 5_000);
      header = ["Cliente", "Telefone", "Atendimentos concluídos", "Último atendimento"];
      rows = r.inactiveList.map((c) => [c.name, c.phone ?? "", c.total, day(c.last_at)]);
      break;
    }
    case "estoque": {
      const products = await db.product.findMany({
        where: { barbershopId: t.barbershopId },
        orderBy: { name: "asc" },
        take: MAX_ROWS,
      });
      header = ["Produto", "Código interno", "Código de barras", "Categoria", "Estoque", "Mínimo", "Unidade", "Custo (R$)", "Preço (R$)", "Situação"];
      rows = products.map((p) => [
        p.name,
        p.internalCode ?? "",
        p.barcode ?? "",
        p.category ?? "",
        p.stockQuantity,
        p.minStock,
        p.unit,
        centsCell(p.costCents),
        centsCell(p.priceCents),
        p.active ? "Ativo" : "Inativo",
      ]);
      break;
    }
  }

  await db.auditLog.create({
    data: {
      barbershopId: t.barbershopId,
      actorId: t.user.id,
      action: "report.export",
      resourceType: "Report",
      resourceId: tipo,
      after: { from: period.from, to: period.to, rows: rows.length },
    },
  });

  const filename = `barbermarker-${tipo}-${period.from}-a-${period.to}.csv`;
  return new Response(toCsv(header, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
