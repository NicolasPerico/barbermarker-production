import type { Metadata } from "next";
import Link from "next/link";
import { confirmEmailAction } from "@/app/actions/account";
import { ActionForm } from "@/components/forms/ActionForm";
import { checkEmailToken } from "@/server/account";

export const metadata: Metadata = { title: "Confirmar e-mail", referrer: "no-referrer" };

// A confirmação é um botão (POST), não a simples abertura do link: antivírus e pré-visualizadores de e-mail
// abrem links sozinhos, e isso não pode contar como "a pessoa confirmou".
export default async function VerifyEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const status = await checkEmailToken(token, "VERIFY_EMAIL");

  if (status !== "ok") {
    return (
      <>
        <h2 className="font-display text-4xl font-bold">Link indisponível</h2>
        <p className="mt-3 text-neutral-400">
          {status === "expired" ? "Este link expirou." : "Este link já foi usado ou não existe."} Entre na sua conta e
          peça um novo pelo aviso no topo da tela.
        </p>
        <Link href="/painel" className="btn-ghost mt-8">Ir para o painel</Link>
      </>
    );
  }

  return (
    <>
      <h2 className="font-display text-4xl font-bold">Confirmar e-mail</h2>
      <p className="mt-2 text-neutral-400">Clique no botão para confirmar que este e-mail é seu.</p>
      <div className="mt-8">
        <ActionForm action={confirmEmailAction} submitLabel="Confirmar meu e-mail" pendingLabel="Confirmando…">
          <input type="hidden" name="token" value={token} />
        </ActionForm>
      </div>
      <Link href="/painel" className="mt-6 inline-block text-sm text-brass-300 underline underline-offset-4">Ir para o painel</Link>
    </>
  );
}
