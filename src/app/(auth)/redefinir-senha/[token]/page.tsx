import type { Metadata } from "next";
import Link from "next/link";
import { checkEmailToken } from "@/server/account";
import { ResetForm } from "./ResetForm";

export const metadata: Metadata = { title: "Nova senha", referrer: "no-referrer" };

export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const status = await checkEmailToken(token, "RESET_PASSWORD");

  if (status !== "ok") {
    return (
      <>
        <h2 className="font-display text-4xl font-bold">Link indisponível</h2>
        <p className="mt-3 text-neutral-400">
          {status === "expired" ? "Este link expirou." : "Este link já foi usado ou não existe."} Peça um novo para continuar.
        </p>
        <Link href="/esqueci-senha" className="btn-primary mt-8">Pedir novo link</Link>
      </>
    );
  }

  return (
    <>
      <h2 className="font-display text-4xl font-bold">Crie uma senha nova</h2>
      <p className="mt-2 text-neutral-400">Depois de salvar, você entra de novo em todos os aparelhos.</p>
      <ResetForm token={token} />
    </>
  );
}
