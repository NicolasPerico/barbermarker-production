import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { formatBRL } from "@/lib/money";
import { MOVEMENT_LABEL } from "@/lib/stock";
import { fmtDayShort, fmtTime } from "@/lib/format";
import { ActionForm } from "@/components/forms/ActionForm";
import { ProductFields } from "@/components/products/ProductFields";
import { StockBadge } from "@/components/products/StockBadge";
import { moveStockAction, saveProductAction, toggleProductAction } from "../actions";

export const metadata: Metadata = { title: "Produto" };

export default async function ProductPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const t = await requireTenant(slug);
  const canProducts = t.can("products.manage");
  const canStock = t.can("stock.manage");
  if (!canProducts && !canStock) notFound();

  const p = await db.product.findFirst({ where: { id, barbershopId: t.barbershopId } });
  if (!p) notFound();

  const [movements, reserved] = await Promise.all([
    db.stockMovement.findMany({ where: { productId: p.id, barbershopId: t.barbershopId }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.saleItem.aggregate({
      where: { productId: p.id, sale: { barbershopId: t.barbershopId, status: "PENDING" } },
      _sum: { quantity: true },
    }),
  ]);
  const actors = await db.user.findMany({
    where: { id: { in: [...new Set(movements.map((m) => m.actorId))] } },
    select: { id: true, name: true },
  });
  const actorName = new Map(actors.map((a) => [a.id, a.name]));
  const pending = reserved._sum.quantity ?? 0;
  const tz = t.shop.timezone;
  const margin = p.priceCents > 0 && p.costCents > 0 ? Math.round(((p.priceCents - p.costCents) / p.priceCents) * 100) : null;

  return (
    <>
      <Link href={`/b/${slug}/produtos`} className="text-sm text-neutral-400 hover:text-brass-300">Voltar para produtos</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-4xl font-bold">{p.name}</h1>
        <StockBadge quantity={p.stockQuantity} minStock={p.minStock} unit={p.unit} />
        {!p.active && <span className="rounded-full bg-ink-600 px-2.5 py-1 text-xs">Inativo</span>}
      </div>
      <p className="mt-1 text-neutral-400">
        {formatBRL(p.priceCents)}
        {margin !== null && ` · margem de ${margin}% sobre o custo de ${formatBRL(p.costCents)}`}
        {pending > 0 && ` · ${pending} ${p.unit} em vendas pendentes, ainda não baixados`}
      </p>

      {canStock && (
        <section className="mt-8 rounded-lg border border-ink-600 bg-ink-800 p-6">
          <h2 className="text-xl font-semibold">Movimentar estoque</h2>
          <p className="mt-1 text-sm text-neutral-400">
            Vendas baixam o estoque sozinhas ao serem finalizadas. Use isto para compras, perdas e contagens.
          </p>
          <ActionForm action={moveStockAction} submitLabel="Registrar movimentação" className="mt-5 grid gap-4 sm:max-w-lg">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="productId" value={p.id} />
            <label className="grid gap-1.5 text-sm text-neutral-300">
              Tipo
              <select name="type" defaultValue="ENTRY" className="field">
                <option value="ENTRY">Entrada (compra, reposição)</option>
                <option value="EXIT">Saída (uso interno, brinde)</option>
                <option value="LOSS">Perda (vencido, quebrado)</option>
                <option value="RETURN">Devolução de cliente</option>
                <option value="ADJUSTMENT">Ajuste: informar a contagem física</option>
              </select>
            </label>
            <label className="grid gap-1.5 text-sm text-neutral-300">
              Quantidade (no ajuste, quantos existem de fato)
              <input type="number" name="quantity" min={0} required className="field" />
            </label>
            <label className="grid gap-1.5 text-sm text-neutral-300">
              Motivo (obrigatório, exceto em entradas)
              <input name="reason" maxLength={200} className="field" />
            </label>
          </ActionForm>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Histórico de movimentações</h2>
        {movements.length === 0 ? (
          <p className="mt-3 text-neutral-400">Nenhuma movimentação ainda.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {movements.map((m) => (
              <li key={m.id} className="grid grid-cols-[auto_1fr_auto] items-baseline gap-4 rounded-md border border-ink-600 px-4 py-3">
                <span className={`font-display text-xl font-bold tabular-nums ${m.quantity < 0 ? "text-red-300" : "text-emerald-300"}`}>
                  {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px]">
                    {MOVEMENT_LABEL[m.type] ?? m.type}
                    {m.saleId && (
                      <Link href={`/b/${slug}/vendas/${m.saleId}`} className="ml-2 text-sm text-brass-300 underline underline-offset-4">ver venda</Link>
                    )}
                  </span>
                  {m.reason && <span className="block truncate text-sm text-neutral-400">{m.reason}</span>}
                </span>
                <span className="text-right text-xs text-neutral-500">
                  {fmtDayShort(m.createdAt, tz)} {fmtTime(m.createdAt, tz)}
                  <span className="block">{actorName.get(m.actorId) ?? ""}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canProducts && (
        <section className="mt-10 rounded-lg border border-ink-600 bg-ink-800 p-6">
          <h2 className="text-xl font-semibold">Dados do produto</h2>
          <ActionForm action={saveProductAction} submitLabel="Salvar produto" className="mt-5 grid gap-5">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="productId" value={p.id} />
            <ProductFields idPrefix={p.id} values={p} />
          </ActionForm>
          <form action={toggleProductAction} className="mt-5">
            <input type="hidden" name="slug" value={slug} />
            <input type="hidden" name="productId" value={p.id} />
            <button className="btn-ghost">{p.active ? "Desativar produto" : "Reativar produto"}</button>
          </form>
        </section>
      )}
    </>
  );
}
