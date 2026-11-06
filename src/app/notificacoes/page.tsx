import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { ClientShell } from "@/components/layout/ClientShell";
import { markAllReadAction, markReadAction, setEmailPreferenceAction } from "./actions";

export const metadata: Metadata = { title: "Notificações" };

function when(d: Date) {
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ salvo?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/notificacoes");
  const sp = await searchParams;

  const items = await db.notification.findMany({
    where: { userId: user.id, channel: "IN_APP" },
    orderBy: { createdAt: "desc" },
    take: 60,
    include: { barbershop: { select: { name: true } } },
  });
  const unread = items.filter((n) => !n.readAt).length;

  return (
    <ClientShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Notificações</h1>
          <p className="mt-1 text-neutral-400">{unread ? `${unread} não lida${unread > 1 ? "s" : ""}` : "Tudo em dia."}</p>
        </div>
        {unread > 0 && (
          <form action={markAllReadAction}>
            <button className="btn-ghost">Marcar todas como lidas</button>
          </form>
        )}
      </div>

      {items.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
          Nenhuma notificação ainda. Confirmações, cancelamentos, lembretes e avisos de estoque aparecem aqui.
        </p>
      ) : (
        <ul className="mt-8 grid gap-2">
          {items.map((n) => (
            <li
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-5 py-4 ${
                n.readAt ? "border-ink-700 bg-transparent" : "border-brass/40 bg-ink-800"
              }`}
            >
              <div className="min-w-0">
                <p className="font-semibold">
                  {!n.readAt && <span aria-hidden className="mr-2 inline-block h-2 w-2 rounded-full bg-brass align-middle" />}
                  {n.title}
                  {!n.readAt && <span className="sr-only"> (não lida)</span>}
                </p>
                <p className="mt-0.5 text-[15px] text-neutral-300">{n.body}</p>
                <p className="mt-1 text-xs text-neutral-500">
                  {when(n.createdAt)}
                  {n.barbershop && ` · ${n.barbershop.name}`}
                </p>
              </div>
              {!n.readAt && (
                <form action={markReadAction}>
                  <input type="hidden" name="id" value={n.id} />
                  <button className="btn-ghost text-sm">Marcar como lida</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}

      <section className="mt-12 rounded-lg border border-ink-600 p-5">
        <h2 className="text-xl font-semibold">E-mails</h2>
        {sp.salvo && (
          <p role="status" className="mt-3 text-sm text-brass-300">Preferência salva.</p>
        )}
        <form action={setEmailPreferenceAction} className="mt-4 grid gap-4">
          <label className="flex items-start gap-3">
            <input type="checkbox" name="notifyByEmail" defaultChecked={user.notifyByEmail} className="mt-1 h-4 w-4 accent-[#D9A441]" />
            <span>
              Receber por e-mail confirmações, cancelamentos e lembretes de agendamento
              <span className="block text-sm text-neutral-500">
                E-mails de segurança (senha, confirmação de conta) e convites sempre são enviados.
              </span>
            </span>
          </label>
          <button className="btn-primary justify-self-start">Salvar</button>
        </form>
      </section>
    </ClientShell>
  );
}
