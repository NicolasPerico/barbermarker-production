import { acceptPendingInviteAction, declinePendingInviteAction } from "@/app/convites/actions";
import { inviteMessage } from "@/lib/invite-messages";
import { pendingInvitationsFor } from "@/server/invitations";

const fmtDate = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/**
 * Convites de equipe pendentes para o e-mail da pessoa logada. Complementa o link do e-mail:
 * quem cria a conta ou entra direto pelo site também enxerga e aceita o convite.
 */
export async function PendingInvites({
  user,
  back,
  error,
}: {
  user: { email: string; emailVerifiedAt: Date | null };
  /** Caminho desta tela, para onde voltar em caso de erro ou recusa. */
  back: string;
  /** Código de erro vindo da URL (?convite=...). Só exibe textos conhecidos. */
  error?: string;
}) {
  const invites = await pendingInvitationsFor(user.email);
  const msg = inviteMessage(error);
  if (!invites.length && !msg) return null;

  return (
    <section aria-labelledby="pending-invites" className="mt-6 grid gap-3">
      <h2 id="pending-invites" className="sr-only">Convites pendentes</h2>
      {msg && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {msg}
        </p>
      )}
      {invites.map((inv) => (
        <div key={inv.id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-brass/50 bg-brass/10 px-5 py-4">
          <div className="min-w-0">
            <p className="font-semibold text-bone">
              {inv.barbershop.name} convidou você para a equipe
            </p>
            <p className="text-sm text-neutral-300">
              Como {inv.role === "OWNER" ? "proprietário" : "profissional"}
              {inv.barbershop.city ? ` · ${inv.barbershop.city}` : ""} · válido até {fmtDate(inv.expiresAt)}
            </p>
            {!user.emailVerifiedAt && (
              <p className="mt-1 text-xs text-amber-200">
                Para aceitar por aqui, confirme seu e-mail primeiro. Ou use o link que chegou no e-mail do convite.
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <form action={declinePendingInviteAction}>
              <input type="hidden" name="invitationId" value={inv.id} />
              <input type="hidden" name="back" value={back} />
              <button className="btn-ghost">Recusar</button>
            </form>
            <form action={acceptPendingInviteAction}>
              <input type="hidden" name="invitationId" value={inv.id} />
              <input type="hidden" name="back" value={back} />
              <button className="btn-primary" disabled={!user.emailVerifiedAt}>
                Aceitar convite
              </button>
            </form>
          </div>
        </div>
      ))}
    </section>
  );
}
