import type { Metadata } from "next";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { systemInfo } from "@/server/admin";
import { Icon } from "@/components/ui/Icon";

export const metadata: Metadata = { title: "Sistema" };
export const dynamic = "force-dynamic";

const fmt = (d: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");
const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

export default async function AdminSystem() {
  await requirePlatformAdmin();
  const s = await systemInfo();
  const latencyTone = s.latencyMs < 20 ? "text-emerald-300" : s.latencyMs < 100 ? "text-amber-300" : "text-red-300";

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Sistema</h1>
      <p className="mt-1 text-neutral-400">Saúde, configuração e banco de dados. Segredos nunca aparecem aqui, só se estão definidos.</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Latência do banco", `${s.latencyMs} ms`, latencyTone],
          ["Tamanho do banco", s.dbSize, ""],
          ["Conexões abertas", String(s.connections), ""],
          ["Sessões ativas", String(s.sessions), ""],
          ["Node.js", `${s.runtime.node} · ${s.runtime.env}`, ""],
          ["Memória do processo", `${s.runtime.rssMb} MB (heap ${s.runtime.heapMb} MB)`, ""],
          ["No ar há", `${s.runtime.uptimeMin} min`, ""],
          ["Imagens enviadas", `${s.media.count} · ${mb(s.media.bytes)}`, ""],
        ].map(([k, v, tone]) => (
          <div key={k} className="rounded-2xl border border-ink-600 bg-ink-800/60 p-4">
            <p className="text-sm text-neutral-400">{k}</p>
            <p className={`mt-1 text-lg font-semibold ${tone}`}>{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-neutral-500">{s.postgres} · {s.runtime.platform} · {s.rateLimitBuckets} janelas do limitador de tentativas</p>

      <section className="mt-8 rounded-2xl border border-ink-600 p-5">
        <h2 className="font-semibold">Configuração</h2>
        <ul className="mt-3 grid gap-2 text-sm">
          {s.config.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink-800/50 px-3 py-2">
              <span className="flex items-center gap-2">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full ${c.ok ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>
                  <Icon name={c.ok ? "check" : "x"} size={12} strokeWidth={3} />
                </span>
                <span className="font-mono">{c.key}</span>
                {c.value && <span className="font-mono text-xs text-neutral-500">= {c.value}</span>}
              </span>
              <span className="text-xs text-neutral-500">{c.need}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-ink-600 p-5">
          <h2 className="font-semibold">Maiores tabelas</h2>
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-neutral-500">
              <tr>
                <th className="py-1">Tabela</th>
                <th className="py-1 text-right">Linhas (aprox.)</th>
                <th className="py-1 text-right">Tamanho</th>
              </tr>
            </thead>
            <tbody>
              {s.tables.map((t) => (
                <tr key={t.name} className="border-t border-ink-700">
                  <td className="py-1.5 font-mono text-xs">{t.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{t.rows.toLocaleString("pt-BR")}</td>
                  <td className="py-1.5 text-right text-neutral-400">{t.size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="rounded-2xl border border-ink-600 p-5">
          <h2 className="font-semibold">Migrations aplicadas</h2>
          <ul className="mt-3 grid gap-1.5 text-sm">
            {s.migrations.map((m) => (
              <li key={m.name} className="flex justify-between gap-2">
                <span className="truncate font-mono text-xs">{m.name}</span>
                <span className={`shrink-0 text-xs ${m.rolledBack ? "text-red-300" : m.finished ? "text-neutral-500" : "text-amber-300"}`}>
                  {m.rolledBack ? "desfeita" : m.finished ? fmt(m.finished) : "incompleta"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="mt-8 rounded-2xl border border-ink-600 p-5">
        <h2 className="font-semibold">Últimos avisos do gateway (webhook)</h2>
        {s.paymentEvents.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-500">Nenhum recebido.</p>
        ) : (
          <ul className="mt-3 grid gap-1.5 text-sm">
            {s.paymentEvents.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2">
                <span className="font-mono text-xs">
                  {e.type} · {e.paymentId ?? "—"}
                </span>
                <span className={`text-xs ${e.error ? "text-red-300" : e.processedAt ? "text-emerald-300" : "text-amber-300"}`} title={e.error ?? undefined}>
                  {e.error ? `erro: ${e.error.slice(0, 60)}` : e.processedAt ? "processado" : "pendente"} · {fmt(e.receivedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8 rounded-2xl border border-ink-600 p-5 text-sm text-neutral-400">
        <h2 className="font-semibold text-bone">Endpoints de operação</h2>
        <ul className="mt-2 grid gap-1 font-mono text-xs">
          <li>GET /api/health → monitor e balanceador (200 ok, 503 sem banco)</li>
          <li>POST /api/cron (Bearer CRON_SECRET) → e-mails, lembretes, avisos de cobrança, limpeza</li>
          <li>npm run jobs → o mesmo, por linha de comando</li>
          <li>POST /api/webhooks/asaas (cabeçalho asaas-access-token) → pagamentos da assinatura</li>
        </ul>
      </section>
    </div>
  );
}
