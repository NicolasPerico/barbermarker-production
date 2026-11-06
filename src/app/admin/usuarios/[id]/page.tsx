import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { STATUS_LABEL } from "@/lib/format";
import { formatBRL } from "@/lib/money";
import { anonymizeUserAdminAction, resendVerificationAdminAction, revokeSessionsAction, setPlatformAdminAction, unlockUserAction } from "../actions";

export const metadata: Metadata = { title: "Usuário" };

const fmt = (d: Date | null | undefined) =>
  d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const OK: Record<string, string> = {
  sessoes: "Todas as sessões foram encerradas. A pessoa precisa entrar de novo.",
  desbloqueado: "Conta desbloqueada.",
  verificacao: "E-mail de verificação reenviado.",
  admin: "Agora é administrador da plataforma.",
  semadmin: "Deixou de ser administrador da plataforma.",
  proprio: "Você não pode tirar o seu próprio acesso de administrador.",
  anonimizado: "Conta excluída (anonimizada) a pedido do titular.",
  bloqueado: "Não foi possível excluir: a pessoa é a única proprietária de uma barbearia ou a última administradora.",
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-600 bg-ink-800/50 p-5">
      <h2 className="font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default async function AdminUser({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string }> }) {
  await requirePlatformAdmin();
  const me = await getCurrentUser();
  const { id } = await params;
  const { ok } = await searchParams;
  const now = new Date();

  const user = await db.user.findUnique({
    where: { id },
    include: {
      memberships: { include: { barbershop: { select: { id: true, name: true, slug: true } } }, orderBy: { createdAt: "asc" } },
      sessions: { orderBy: { createdAt: "desc" }, take: 15 },
      _count: { select: { appointments: true, notifications: true } },
    },
  });
  if (!user) notFound();

  const [appointments, actions, emails, spent] = await Promise.all([
    db.appointment.findMany({
      where: { clientId: id },
      orderBy: { startsAt: "desc" },
      take: 10,
      include: { barbershop: { select: { name: true } }, service: { select: { name: true } } },
    }),
    db.auditLog.findMany({ where: { actorId: id }, orderBy: { createdAt: "desc" }, take: 15, include: { barbershop: { select: { name: true } } } }),
    db.emailOutbox.findMany({ where: { userId: id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, template: true, subject: true, status: true, createdAt: true, lastError: true } }),
    db.appointment.aggregate({ where: { clientId: id, status: "COMPLETED" }, _sum: { priceCentsSnapshot: true } }),
  ]);
  const locked = user.lockedUntil && user.lockedUntil > now;
  const activeSessions = user.sessions.filter((s) => !s.revokedAt && s.expiresAt > now).length;

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/admin/usuarios" className="text-sm text-brass-300 underline underline-offset-4">Voltar aos usuários</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">{user.name}</h1>
          <p className="text-neutral-400">
            {user.email}
            {user.phone && ` · ${user.phone}`}
          </p>
          <p className="mt-1 font-mono text-xs text-neutral-600">{user.id}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {activeSessions > 0 && (
            <form action={revokeSessionsAction}>
              <input type="hidden" name="userId" value={user.id} />
              <button className="btn-ghost">Encerrar sessões ({activeSessions})</button>
            </form>
          )}
          {locked && (
            <form action={unlockUserAction}>
              <input type="hidden" name="userId" value={user.id} />
              <button className="btn-ghost">Desbloquear login</button>
            </form>
          )}
          {!user.emailVerifiedAt && (
            <form action={resendVerificationAdminAction}>
              <input type="hidden" name="userId" value={user.id} />
              <button className="btn-ghost">Reenviar verificação</button>
            </form>
          )}
          {!(user.isPlatformAdmin && user.id === me?.id) && (
            <form action={setPlatformAdminAction}>
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="on" value={user.isPlatformAdmin ? "0" : "1"} />
              <button className={user.isPlatformAdmin ? "btn-ghost border-red-500/40 text-red-300" : "btn-ghost"}>
                {user.isPlatformAdmin ? "Remover administrador" : "Tornar administrador"}
              </button>
            </form>
          )}
        </div>
      </div>

      {ok && OK[ok] && (
        <p role="status" className="mt-4 rounded-md border border-brass/40 bg-brass/10 px-3.5 py-2.5 text-sm text-brass-300">{OK[ok]}</p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Cadastro", fmt(user.createdAt)],
          ["E-mail verificado", user.emailVerifiedAt ? fmt(user.emailVerifiedAt) : "não"],
          ["Login", locked ? `bloqueado até ${fmt(user.lockedUntil)}` : `${user.failedLogins} tentativa(s) erradas`],
          ["Agendamentos como cliente", `${user._count.appointments} · ${formatBRL(spent._sum.priceCentsSnapshot ?? 0)} concluídos`],
          ["E-mails de agendamento", user.notifyByEmail ? "recebe" : "desligado"],
          ["Notificações", String(user._count.notifications)],
          ["Administrador da plataforma", user.isPlatformAdmin ? "sim" : "não"],
          ["Atualizado", fmt(user.updatedAt)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-ink-700 p-3">
            <p className="text-xs text-neutral-500">{k}</p>
            <p className="mt-0.5 text-sm">{v}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Vínculos com barbearias">
          {user.memberships.length === 0 ? (
            <p className="text-sm text-neutral-500">Nenhum (só cliente).</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {user.memberships.map((m) => (
                <li key={m.id} className="flex justify-between gap-2">
                  <Link href={`/admin/barbearias/${m.barbershop.id}`} className="hover:text-brass-300">{m.barbershop.name}</Link>
                  <span className="text-neutral-400">
                    {m.role === "OWNER" ? "Dono" : "Profissional"} · {m.status === "ACTIVE" ? "ativo" : m.status === "SUSPENDED" ? "suspenso" : "removido"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Sessões recentes">
          <ul className="grid gap-2 text-sm">
            {user.sessions.map((s) => {
              const live = !s.revokedAt && s.expiresAt > now;
              return (
                <li key={s.id} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-neutral-300" title={s.userAgent ?? ""}>{s.userAgent ?? "navegador desconhecido"}</span>
                    <span className="text-xs text-neutral-500">{s.ip ?? "IP —"} · {fmt(s.createdAt)}</span>
                  </span>
                  <span className={`shrink-0 text-xs ${live ? "text-emerald-300" : "text-neutral-500"}`}>{live ? "ativa" : s.revokedAt ? "encerrada" : "expirada"}</span>
                </li>
              );
            })}
            {user.sessions.length === 0 && <li className="text-neutral-500">Nunca entrou.</li>}
          </ul>
        </Card>

        <Card title="Últimos agendamentos (como cliente)">
          <ul className="grid gap-1.5 text-sm">
            {appointments.map((a) => (
              <li key={a.id} className="flex justify-between gap-2">
                <span className="truncate">{fmt(a.startsAt)} · {a.service.name} · {a.barbershop.name}</span>
                <span className="shrink-0 text-neutral-400">{STATUS_LABEL[a.status]}</span>
              </li>
            ))}
            {appointments.length === 0 && <li className="text-neutral-500">Nenhum.</li>}
          </ul>
        </Card>

        <Card title="E-mails enviados">
          <ul className="grid gap-1.5 text-sm">
            {emails.map((e) => (
              <li key={e.id} className="flex justify-between gap-2">
                <span className="truncate" title={e.lastError ?? undefined}>{fmt(e.createdAt)} · {e.subject}</span>
                <span className={`shrink-0 text-xs ${e.status === "FAILED" ? "text-red-300" : e.status === "SENT" ? "text-emerald-300" : "text-neutral-400"}`}>{e.status}</span>
              </li>
            ))}
            {emails.length === 0 && <li className="text-neutral-500">Nenhum.</li>}
          </ul>
        </Card>
      </div>

      <section className="mt-6 rounded-2xl border border-ink-600 p-5">
        <h2 className="font-semibold">Pedidos do titular (LGPD)</h2>
        <p className="mt-1 text-sm text-neutral-400">
          Para pedidos recebidos pelo e-mail do encarregado. A própria pessoa também consegue fazer tudo isso em Minha conta.
        </p>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <a href={`/admin/usuarios/${user.id}/exportar`} className="btn-ghost" download>Gerar cópia dos dados (JSON)</a>
          {!user.deletedAt && user.id !== me?.id && (
            <form action={anonymizeUserAdminAction} className="flex flex-wrap items-center gap-3 rounded-xl border border-red-500/30 px-3 py-2">
              <input type="hidden" name="userId" value={user.id} />
              <label className="flex items-center gap-2 text-sm text-neutral-300">
                <input type="checkbox" name="confirm" required className="h-4 w-4 accent-red-500" /> Confirmo o pedido de exclusão do titular
              </label>
              <button className="btn-ghost border-red-500/50 text-red-300">Excluir (anonimizar) conta</button>
            </form>
          )}
          {user.deletedAt && <p className="text-sm text-neutral-500">Conta excluída em {fmt(user.deletedAt)}.</p>}
        </div>
      </section>

      <div className="mt-6">
        <Card title="O que esta pessoa fez (auditoria)">
          <ul className="grid gap-1.5 text-sm">
            {actions.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2">
                <span className="font-mono text-xs text-brass-300">{a.action}</span>
                <span className="text-neutral-400">{a.barbershop?.name ?? "plataforma"} · {fmt(a.createdAt)}</span>
              </li>
            ))}
            {actions.length === 0 && <li className="text-neutral-500">Nenhuma ação registrada.</li>}
          </ul>
          <Link href={`/admin/auditoria?ator=${encodeURIComponent(user.email)}`} className="mt-3 inline-block text-sm text-brass-300 hover:underline">Ver tudo na auditoria →</Link>
        </Card>
      </div>
    </div>
  );
}
