import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { hashToken } from "@/lib/auth/tokens";
import { getCurrentUser } from "@/lib/auth/session";
import { ActionForm } from "@/components/forms/ActionForm";
import { acceptInviteAction } from "./actions";

export const metadata: Metadata = { title: "Convite" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const user = await getCurrentUser();

  const inv = await db.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { barbershop: { select: { name: true } } },
  });

  const usable = inv && inv.status === "PENDING" && inv.expiresAt > new Date();
  if (!inv || !usable) {
    return (
      <>
        <h2 className="font-display text-4xl font-bold">Convite indisponível</h2>
        <p className="mt-3 text-neutral-400">
          Este convite não existe, já foi usado ou expirou. Peça um novo ao proprietário da barbearia.
        </p>
        <Link href="/painel" className="btn-ghost mt-8">Ir para o painel</Link>
      </>
    );
  }

  const here = `/convite/${token}`;
  const next = encodeURIComponent(here);
  const role = inv.role === "OWNER" ? "proprietário" : "profissional";

  return (
    <>
      <h2 className="font-display text-4xl font-bold">Você foi convidado</h2>
      <p className="mt-3 text-neutral-300">
        A barbearia <strong className="text-bone">{inv.barbershop.name}</strong> convidou {inv.email} para entrar como {role}.
      </p>

      {user ? (
        <div className="mt-8">
          {user.email.toLowerCase() !== inv.email.toLowerCase() && (
            <p className="mb-4 rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
              Você está logado como {user.email}, mas o convite é para {inv.email}.
            </p>
          )}
          <ActionForm action={acceptInviteAction} submitLabel="Aceitar convite" pendingLabel="Entrando…">
            <input type="hidden" name="token" value={token} />
          </ActionForm>
        </div>
      ) : (
        <div className="mt-8 grid gap-3">
          <Link href={`/cadastro?next=${next}`} className="btn-primary">Criar conta e aceitar</Link>
          <Link href={`/entrar?next=${next}`} className="btn-ghost">Já tenho conta</Link>
          <p className="text-sm text-neutral-500">Use o e-mail {inv.email} para conseguir aceitar.</p>
        </div>
      )}
    </>
  );
}
