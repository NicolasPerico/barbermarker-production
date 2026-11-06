import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { LEGAL_DOCS, RETENTION, fmtVersion, legalEntity } from "@/lib/legal";
import { applyRetention } from "@/server/privacy";

export const metadata: Metadata = { title: "Pedidos LGPD" };

const LABEL: Record<string, string> = {
  "lgpd.export": "Cópia de dados baixada pelo titular",
  "lgpd.export_by_admin": "Cópia de dados gerada pela equipe",
  "lgpd.account.delete": "Conta excluída pelo titular",
  "lgpd.account.delete_by_admin": "Conta excluída pela equipe (pedido do titular)",
  "lgpd.consent.accept": "Aceite de documentos atualizado",
  "user.profile.update": "Dados corrigidos pelo titular",
};
const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });

async function runRetentionAction() {
  "use server";
  const admin = await requirePlatformAdmin();
  const r = await applyRetention();
  await audit({ action: "lgpd.retention.run", resourceType: "System", actorId: admin.id, after: r });
  revalidatePath("/admin/privacidade");
}

export default async function AdminPrivacy() {
  await requirePlatformAdmin();
  const e = legalEntity();
  const since = new Date(Date.now() - 30 * 86_400_000);

  const [events, deleted30, exports30, users, current] = await Promise.all([
    db.auditLog.findMany({
      where: { OR: [{ action: { startsWith: "lgpd." } }, { action: "user.profile.update" }] },
      orderBy: { createdAt: "desc" },
      take: 80,
      include: { actor: { select: { id: true, name: true } } },
    }),
    db.auditLog.count({ where: { action: { startsWith: "lgpd.account.delete" }, createdAt: { gte: since } } }),
    db.auditLog.count({ where: { action: { startsWith: "lgpd.export" }, createdAt: { gte: since } } }),
    db.user.count({ where: { deletedAt: null } }),
    db.user.count({
      where: {
        deletedAt: null,
        AND: Object.entries(LEGAL_DOCS).map(([doc, d]) => ({ consents: { some: { document: doc, version: d.version } } })),
      },
    }),
  ]);
  const lastRun = events.find((x) => x.action === "lgpd.retention.run");

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Pedidos LGPD</h1>
      <p className="mt-1 text-neutral-400">Pedidos de titulares, aceites dos documentos e limpeza automática dos dados.</p>

      {(!e.dpoEmail || !e.cnpj || !e.address) && (
        <p role="alert" className="mt-5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Faltam dados do controlador nos documentos públicos: {[!e.cnpj && "LEGAL_CNPJ", !e.address && "LEGAL_ADDRESS", !e.dpoEmail && "DPO_EMAIL / DPO_NAME"].filter(Boolean).join(", ")}.
          Configure antes de publicar.
        </p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Aceitaram a versão atual", `${current} de ${users}`, `${users ? Math.round((current / users) * 100) : 0}% das contas`],
          ["Contas excluídas (30 dias)", String(deleted30), "pelo titular ou a pedido"],
          ["Cópias de dados (30 dias)", String(exports30), "acesso e portabilidade"],
          ["Encarregado (DPO)", e.dpoName ?? "não configurado", e.dpoEmail ?? "configure DPO_EMAIL"],
        ].map(([k, v, h]) => (
          <div key={k} className="rounded-2xl border border-ink-600 bg-ink-800/60 p-4">
            <p className="text-sm text-neutral-400">{k}</p>
            <p className="mt-1 text-lg font-semibold">{v}</p>
            <p className="text-xs text-neutral-500">{h}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-ink-600 p-5">
          <h2 className="font-semibold">Documentos em vigor</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {Object.values(LEGAL_DOCS).map((d) => (
              <li key={d.path} className="flex justify-between">
                <Link href={d.path} target="_blank" className="hover:text-brass-300">{d.title}</Link>
                <span className="text-neutral-400">versão de {fmtVersion(d.version)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-neutral-500">
            Para publicar uma nova versão: altere o texto e a versão em <span className="font-mono">src/lib/legal.ts</span>. Todos verão o pedido de
            novo aceite no próximo acesso.
          </p>
        </section>
        <section className="rounded-2xl border border-ink-600 p-5">
          <h2 className="font-semibold">Prazos de guarda (limpeza automática)</h2>
          <ul className="mt-3 grid gap-1 text-sm text-neutral-300">
            <li>Registros de acesso: {RETENTION.sessionsDays} dias</li>
            <li>Links de e-mail vencidos: {RETENTION.tokensDays} dias</li>
            <li>E-mails enviados: {RETENTION.emailsDays} dias</li>
            <li>Notificações lidas: {RETENTION.notificationsReadDays} dias (qualquer: {RETENTION.notificationsAnyDays})</li>
            <li>Avisos do gateway: {RETENTION.paymentEventsDays} dias</li>
            <li>Contas nunca confirmadas e sem uso: {RETENTION.unverifiedAccountDays} dias</li>
          </ul>
          <form action={runRetentionAction} className="mt-4 flex flex-wrap items-center gap-3">
            <button className="btn-ghost">Rodar limpeza agora</button>
            <span className="text-xs text-neutral-500">
              Roda sozinha junto com as tarefas agendadas.{lastRun && ` Última manual: ${fmt(lastRun.createdAt)}.`}
            </span>
          </form>
        </section>
      </div>

      <section className="mt-8">
        <h2 className="text-xl font-semibold">Histórico</h2>
        <ul className="mt-3 grid gap-2">
          {events.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-700 px-4 py-3 text-sm">
              <span>
                {LABEL[x.action] ?? x.action}
                {x.resourceType === "User" && x.resourceId && (
                  <Link href={`/admin/usuarios/${x.resourceId}`} className="ml-2 text-brass-300 hover:underline">ver conta</Link>
                )}
                {x.action === "lgpd.retention.run" && x.after && <span className="ml-2 font-mono text-xs text-neutral-500">{JSON.stringify(x.after)}</span>}
              </span>
              <span className="text-xs text-neutral-500">
                {x.actor?.name ?? "titular / sistema"} · {fmt(x.createdAt)}
              </span>
            </li>
          ))}
          {events.length === 0 && <li className="rounded-xl border border-dashed border-ink-600 p-6 text-center text-neutral-500">Nenhum pedido ainda.</li>}
        </ul>
      </section>
    </div>
  );
}
