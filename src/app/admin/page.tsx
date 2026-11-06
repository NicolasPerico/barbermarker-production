import type { Metadata } from "next";
import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { formatBRL } from "@/lib/money";
import { platformOverview } from "@/server/admin";
import { BarChart } from "@/components/reports/BarChart";
import { LineChart } from "@/components/reports/LineChart";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ActionForm } from "@/components/forms/ActionForm";
import { Field } from "@/components/forms/Field";
import { createBarbershopAction } from "./actions";

export const metadata: Metadata = { title: "Administração" };

function Kpi({ label, value, hint, icon, href }: { label: string; value: string; hint?: string; icon: IconName; href?: string }) {
  const inner = (
    <>
      <span className="flex items-center justify-between text-sm text-neutral-400">
        {label}
        <Icon name={icon} size={18} className="text-brass/70" />
      </span>
      <span className="mt-1 block font-display text-3xl font-bold tabular-nums">{value}</span>
      {hint && <span className="mt-0.5 block text-xs text-neutral-500">{hint}</span>}
    </>
  );
  const cls = "block rounded-2xl border border-ink-600 bg-ink-800/70 p-4 transition-colors";
  return href ? (
    <Link href={href} className={`${cls} hover:border-brass`}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

const short = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

export default async function AdminHome() {
  await requirePlatformAdmin();
  const o = await platformOverview();

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Visão geral da plataforma</h1>
      <p className="mt-1 text-neutral-400">Números de todas as barbearias. Valores dos últimos 30 dias, salvo indicação.</p>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Receita recorrente (MRR)" value={formatBRL(o.mrrCents)} hint={`+ ${formatBRL(o.potentialCents)} em teste`} icon="wallet" />
        <Kpi label="Recebido de assinaturas" value={formatBRL(o.billed30Cents)} hint="pagamentos registrados" icon="card" />
        <Kpi label="Barbearias" value={String(o.shops.total)} hint={`${o.shops.active} ativas · ${o.shops.new30} novas`} icon="store" href="/admin/barbearias" />
        <Kpi label="Usuários" value={String(o.users.total)} hint={`+${o.users.new7} na semana · ${o.users.verifiedPct}% verificados`} icon="users" href="/admin/usuarios" />
        <Kpi label="Agendamentos criados" value={String(o.appointments.last30)} hint={`${o.appointments.today} hoje · ${o.appointments.completed} concluídos no total`} icon="calendar" />
        <Kpi label="Movimentado nas barbearias" value={formatBRL(o.gmv30Cents)} hint={`${o.sales30} vendas finalizadas`} icon="cart" />
        <Kpi label="Profissionais e donos" value={String(o.users.staff)} hint={`${o.users.total - o.users.staff} só clientes`} icon="scissors" />
        <Kpi
          label="Fila de e-mails"
          value={String(o.emails.PENDING ?? 0)}
          hint={`${o.emails.FAILED ?? 0} com falha · ${o.emails.SENT ?? 0} enviados`}
          icon="mail"
          href="/admin/emails"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-4">
        {(
          [
            ["trial", "Em teste", "bg-sky-400"],
            ["active", "Pagantes", "bg-emerald-400"],
            ["grace", "Em carência", "bg-amber-400"],
            ["readonly", "Somente consulta", "bg-red-400"],
          ] as const
        ).map(([k, label, tone]) => (
          <div key={k} className="rounded-2xl border border-ink-700 p-4">
            <p className="flex items-center gap-2 text-sm text-neutral-400">
              <span className={`h-2 w-2 rounded-full ${tone}`} /> {label}
            </p>
            <p className="font-display text-2xl font-bold">{o.shops.byState[k]}</p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div className={`h-full ${tone}`} style={{ width: `${o.shops.total ? (o.shops.byState[k] / o.shops.total) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-ink-600 bg-ink-800/50 p-5">
          <h2 className="font-semibold">Novos usuários por dia</h2>
          <BarChart caption="Novos usuários por dia" data={o.signups.map((d, i) => ({ label: short(d.day), value: d.value, display: `${d.value}`, tick: i % 5 === 4 }))} />
        </section>
        <section className="rounded-2xl border border-ink-600 bg-ink-800/50 p-5">
          <h2 className="font-semibold">Agendamentos criados por dia</h2>
          <LineChart caption="Agendamentos criados por dia" data={o.apptSeries.map((d, i) => ({ label: short(d.day), value: d.value, display: `${d.value}`, tick: i % 5 === 4 }))} />
        </section>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-ink-600 p-5">
          <h2 className="font-semibold">Testes acabando em 7 dias</h2>
          {o.trialsEnding.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-500">Nenhum.</p>
          ) : (
            <ul className="mt-3 grid gap-1.5 text-sm">
              {o.trialsEnding.map((s) => (
                <li key={s.id} className="flex justify-between gap-2">
                  <Link href={`/admin/barbearias/${s.id}`} className="hover:text-brass-300">{s.name}</Link>
                  <span className="text-neutral-500">{s.until?.toLocaleDateString("pt-BR", { timeZone: "UTC" })}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-2xl border border-ink-600 p-5">
          <h2 className="font-semibold">Em somente consulta (sem pagamento)</h2>
          {o.blocked.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-500">Nenhuma.</p>
          ) : (
            <ul className="mt-3 grid gap-1.5 text-sm">
              {o.blocked.map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/barbearias/${s.id}`} className="text-red-300 hover:underline">{s.name}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-8 rounded-2xl border border-ink-600 bg-ink-800 p-6">
        <h2 className="text-xl font-semibold">Nova barbearia</h2>
        <ActionForm action={createBarbershopAction} submitLabel="Criar barbearia" pendingLabel="Criando…" className="mt-5 grid gap-5 sm:max-w-md">
          <Field label="Nome" name="name">
            <input id="name" name="name" required className="field" />
          </Field>
          <Field label="Endereço na URL (slug)" name="slug">
            <input id="slug" name="slug" required placeholder="barbearia-do-joao" className="field" />
          </Field>
          <Field label="E-mail do proprietário" name="ownerEmail">
            <input id="ownerEmail" name="ownerEmail" type="email" required className="field" />
          </Field>
        </ActionForm>
      </section>
    </div>
  );
}
