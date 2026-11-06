import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { LEGAL_DOCS, fmtVersion, legalEntity } from "@/lib/legal";
import { ClientShell } from "@/components/layout/ClientShell";
import { ActionForm } from "@/components/forms/ActionForm";
import { Icon, type IconName } from "@/components/ui/Icon";
import { deletionBlockers } from "@/server/privacy";
import { changePasswordAction, deleteAccountAction, revokeOtherSessionsAction, updateProfileAction } from "./actions";

export const metadata: Metadata = { title: "Minha conta" };

const fmt = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Card({ id, icon, title, desc, children, danger }: { id?: string; icon: IconName; title: string; desc?: React.ReactNode; children: React.ReactNode; danger?: boolean }) {
  return (
    <section id={id} className={`scroll-mt-24 rounded-2xl border p-6 ${danger ? "border-red-500/40" : "border-ink-600 bg-ink-800/50"}`}>
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <Icon name={icon} size={20} className={danger ? "text-red-300" : "text-brass-300"} /> {title}
      </h2>
      {desc && <p className="mt-1 text-sm text-neutral-400">{desc}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Input({ label, name, ...rest }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm text-neutral-300">{label}</label>
      <input id={name} name={name} className="field" {...rest} />
    </div>
  );
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ sessoes?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/conta");
  const sp = await searchParams;
  const now = new Date();
  const e = legalEntity();

  const [sessions, consents, blockers, shops] = await Promise.all([
    db.session.findMany({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.consentRecord.findMany({ where: { userId: user.id }, orderBy: { acceptedAt: "desc" }, take: 10 }),
    deletionBlockers(user.id),
    db.barbershop.findMany({ where: { appointments: { some: { clientId: user.id } } }, select: { name: true }, take: 20 }),
  ]);

  return (
    <ClientShell skipConsent>
      <h1 className="font-display text-4xl font-bold">Minha conta</h1>
      <p className="mt-1 text-neutral-400">Seus dados, sua senha e seus direitos de privacidade.</p>

      <nav className="mt-6 flex flex-wrap gap-2 text-sm">
        {[
          ["#dados", "Dados pessoais"],
          ["#senha", "Senha e acessos"],
          ["#privacidade", "Privacidade"],
          ["#excluir", "Excluir conta"],
        ].map(([h, l]) => (
          <a key={h} href={h} className="rounded-full border border-ink-600 px-3.5 py-1.5 text-neutral-300 transition-colors hover:border-brass">
            {l}
          </a>
        ))}
      </nav>

      <div className="mt-8 grid gap-6">
        <Card id="dados" icon="user" title="Dados pessoais" desc="Mantenha seus dados corretos (LGPD, art. 18, III).">
          <ActionForm action={updateProfileAction} submitLabel="Salvar dados" className="grid gap-4">
            <Input label="Nome completo" name="name" defaultValue={user.name} required autoComplete="name" />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="E-mail" name="email" type="email" defaultValue={user.email} required autoComplete="email" />
              <Input label="Telefone com DDD" name="phone" type="tel" defaultValue={user.phone ?? ""} required autoComplete="tel" />
            </div>
            <Input label="Senha atual (só se for trocar o e-mail)" name="currentPassword" type="password" autoComplete="current-password" />
            <p className="text-xs text-neutral-500">
              {user.emailVerifiedAt ? "E-mail confirmado." : "E-mail ainda não confirmado."} Trocar o e-mail pede uma nova confirmação.
            </p>
          </ActionForm>
          <p className="mt-4 text-sm text-neutral-400">
            E-mails de agendamento: <Link href="/notificacoes" className="text-brass-300 underline underline-offset-4">preferências de notificação</Link>
          </p>
        </Card>

        <Card id="senha" icon="shield" title="Senha e acessos">
          {sp.sessoes && <p role="status" className="mb-4 text-sm text-brass-300">As outras sessões foram encerradas.</p>}
          <ActionForm action={changePasswordAction} submitLabel="Trocar senha" pendingLabel="Trocando…" className="grid gap-4 sm:max-w-md">
            <Input label="Senha atual" name="currentPassword" type="password" required autoComplete="current-password" />
            <Input label="Nova senha" name="password" type="password" required autoComplete="new-password" />
            <Input label="Confirmar nova senha" name="confirmPassword" type="password" required autoComplete="new-password" />
          </ActionForm>
          <h3 className="mt-8 font-semibold">Onde sua conta está aberta</h3>
          <ul className="mt-2 grid gap-2 text-sm">
            {sessions.map((s, i) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-ink-900/60 px-3 py-2">
                <span className="min-w-0 truncate text-neutral-300" title={s.userAgent ?? ""}>
                  {s.userAgent?.slice(0, 70) ?? "Navegador desconhecido"}
                </span>
                <span className="text-xs text-neutral-500">
                  {i === 0 ? "mais recente · " : ""}
                  {s.ip ?? "IP —"} · {fmt(s.createdAt)}
                </span>
              </li>
            ))}
          </ul>
          {sessions.length > 1 && (
            <form action={revokeOtherSessionsAction} className="mt-3">
              <button className="btn-ghost">Sair de todos os outros aparelhos</button>
            </form>
          )}
        </Card>

        <Card id="privacidade" icon="list" title="Privacidade e seus dados" desc="Direitos garantidos pela LGPD (art. 18).">
          <div className="grid gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-600 p-4">
              <div>
                <p className="font-semibold">Baixar uma cópia dos meus dados</p>
                <p className="text-sm text-neutral-400">Arquivo JSON com cadastro, agendamentos, compras, acessos, notificações e aceites.</p>
              </div>
              <a href="/conta/exportar" className="btn-primary gap-2" download>
                <Icon name="upload" size={16} className="rotate-180" /> Baixar meus dados
              </a>
            </div>
            <div>
              <p className="font-semibold">Quem tem seus dados</p>
              <p className="text-sm text-neutral-400">
                {shops.length
                  ? `Barbearias onde você agendou (cada uma é controladora dos dados dos seus atendimentos): ${shops.map((s) => s.name).join(", ")}.`
                  : "Nenhuma barbearia recebeu dados seus por agendamento."}{" "}
                Provedores que trabalham para nós estão listados na <Link href="/privacidade#compartilhamento" className="text-brass-300 underline">Política de Privacidade</Link>.
              </p>
            </div>
            <div>
              <p className="font-semibold">Documentos aceitos</p>
              <ul className="mt-1 grid gap-1 text-sm text-neutral-400">
                {consents.map((c) => (
                  <li key={c.id}>
                    {LEGAL_DOCS[c.document as keyof typeof LEGAL_DOCS]?.title ?? c.document}, versão de {fmtVersion(c.version)} — aceito em {fmt(c.acceptedAt)}
                  </li>
                ))}
                {consents.length === 0 && <li>Nenhum registro.</li>}
              </ul>
            </div>
            <p className="text-sm text-neutral-400">
              Outros pedidos (oposição, revisão, informação sobre compartilhamento):{" "}
              {e.dpoEmail ? (
                <a href={`mailto:${e.dpoEmail}`} className="text-brass-300 underline">{e.dpoEmail}</a>
              ) : (
                "o canal do encarregado indicado na Política de Privacidade"
              )}
              . Respondemos em até 15 dias.
            </p>
          </div>
        </Card>

        <Card
          id="excluir"
          icon="trash"
          title="Excluir minha conta"
          danger
          desc={
            <>
              Seus dados de identificação são apagados na hora e seus horários futuros, cancelados. As barbearias mantêm o histórico de
              atendimentos e vendas sem o seu nome, pelo prazo das obrigações fiscais. Registros de acesso ficam 6 meses, como exige o Marco
              Civil da Internet. <strong className="text-bone">Não dá para desfazer.</strong>
            </>
          }
        >
          {blockers.soleOwner.length > 0 || blockers.lastAdmin ? (
            <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
              {blockers.lastAdmin
                ? "Você é o único administrador da plataforma: nomeie outro antes de excluir a conta."
                : `Você é o único proprietário de ${blockers.soleOwner.join(", ")}. Convide outro proprietário ou peça o encerramento da barbearia antes de excluir a conta.`}
            </p>
          ) : (
            <ActionForm
              action={deleteAccountAction}
              submitLabel="Excluir minha conta para sempre"
              pendingLabel="Excluindo…"
              className="grid gap-4 sm:max-w-md [&>button]:bg-red-500 [&>button]:text-white hover:[&>button]:bg-red-400"
            >
              <Input label="Senha" name="password" type="password" required autoComplete="current-password" />
              <Input label='Digite "EXCLUIR" para confirmar' name="confirmWord" required autoComplete="off" />
            </ActionForm>
          )}
        </Card>
      </div>
    </ClientShell>
  );
}
