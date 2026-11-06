import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { formatBRL } from "@/lib/money";
import { ActionForm } from "@/components/forms/ActionForm";
import { ProductFields } from "@/components/products/ProductFields";
import { StockBadge } from "@/components/products/StockBadge";
import { createProductAction } from "./actions";

export const metadata: Metadata = { title: "Produtos" };

const PAGE_SIZE = 30;

export default async function ProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string; filtro?: string; page?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const t = await requireTenant(slug);
  const canProducts = t.can("products.manage");
  const canStock = t.can("stock.manage");
  if (!canProducts && !canStock) notFound();

  const q = (sp.q ?? "").trim().slice(0, 80);
  const filtro = sp.filtro === "baixo" || sp.filtro === "inativos" ? sp.filtro : "todos";
  const page = Math.max(1, Number(sp.page) || 1);

  const where: Prisma.ProductWhereInput = {
    barbershopId: t.barbershopId,
    active: filtro !== "inativos",
    ...(q && {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { internalCode: { contains: q, mode: "insensitive" } },
        { barcode: { contains: q } },
      ],
    }),
  };

  // "Estoque baixo" compara duas colunas (estoque ≤ mínimo): o Prisma não filtra isso direto,
  // então busca os ids por SQL e pagina sobre eles.
  let lowIds: string[] | null = null;
  if (filtro === "baixo") {
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Product"
      WHERE "barbershopId" = ${t.barbershopId} AND "active" = true AND "stockQuantity" <= "minStock"`;
    lowIds = rows.map((r) => r.id);
  }
  const finalWhere: Prisma.ProductWhereInput = lowIds ? { ...where, id: { in: lowIds } } : where;

  const [products, total, reserved] = await Promise.all([
    db.product.findMany({ where: finalWhere, orderBy: { name: "asc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.product.count({ where: finalWhere }),
    // Quantidade já vendida em vendas pendentes: ainda não saiu do estoque, mas não deveria ser vendida de novo.
    db.saleItem.groupBy({
      by: ["productId"],
      where: { productId: { not: null }, sale: { barbershopId: t.barbershopId, status: "PENDING" } },
      _sum: { quantity: true },
    }),
  ]);
  const reservedBy = new Map(reserved.map((r) => [r.productId, r._sum.quantity ?? 0]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const qs = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    const m = { q: q || undefined, filtro: filtro === "todos" ? undefined : filtro, ...p };
    for (const [k, v] of Object.entries(m)) if (v !== undefined && v !== "") u.set(k, String(v));
    return `/b/${slug}/produtos?${u.toString()}`;
  };

  return (
    <>
      <h1 className="font-display text-4xl font-bold">Produtos e estoque</h1>

      <form role="search" className="mt-6 flex flex-wrap gap-3">
        <input name="q" defaultValue={q} placeholder="Nome, código ou código de barras" aria-label="Buscar produto" className="field max-w-xs" />
        <select name="filtro" defaultValue={filtro} aria-label="Filtro" className="field w-auto">
          <option value="todos">Ativos</option>
          <option value="baixo">Estoque baixo ou zerado</option>
          <option value="inativos">Inativos</option>
        </select>
        <button className="btn-ghost">Filtrar</button>
      </form>

      {products.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
          {q || filtro !== "todos" ? "Nenhum produto com esses filtros." : "Nenhum produto ainda. Cadastre o primeiro abaixo."}
        </p>
      ) : (
        <ul className="mt-6 grid gap-2">
          {products.map((p) => {
            const res = reservedBy.get(p.id) ?? 0;
            return (
              <li key={p.id}>
                <Link
                  href={`/b/${slug}/produtos/${p.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink-600 bg-ink-800 px-5 py-3.5 transition-colors hover:border-brass"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <span className="text-sm text-neutral-400">
                      {formatBRL(p.priceCents)}
                      {p.internalCode ? ` · ${p.internalCode}` : ""}
                      {res > 0 ? ` · ${res} em vendas pendentes` : ""}
                    </span>
                  </span>
                  <StockBadge quantity={p.stockQuantity} minStock={p.minStock} unit={p.unit} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Paginação" className="mt-6 flex items-center gap-3 text-sm text-neutral-400">
          {page > 1 && <Link href={qs({ page: page - 1 })} className="btn-ghost">Anterior</Link>}
          <span>Página {page} de {pages}</span>
          {page < pages && <Link href={qs({ page: page + 1 })} className="btn-ghost">Próxima</Link>}
        </nav>
      )}

      {canProducts && (
        <section className="mt-10 rounded-lg border border-ink-600 bg-ink-800 p-6">
          <h2 className="text-xl font-semibold">Novo produto</h2>
          <ActionForm action={createProductAction} submitLabel="Cadastrar produto" pendingLabel="Cadastrando…" className="mt-5 grid gap-5">
            <input type="hidden" name="slug" value={slug} />
            <ProductFields idPrefix="new" showInitial={canStock} />
          </ActionForm>
        </section>
      )}
    </>
  );
}
