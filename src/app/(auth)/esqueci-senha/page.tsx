import type { Metadata } from "next";
import Link from "next/link";
import { forgotPasswordAction } from "@/app/actions/account";
import { ActionForm } from "@/components/forms/ActionForm";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h2 className="font-display text-4xl font-bold">Esqueci minha senha</h2>
      <p className="mt-2 text-neutral-400">Informe o e-mail da conta. Mandamos um link para você criar uma senha nova.</p>
      <div className="mt-8">
        <ActionForm action={forgotPasswordAction} submitLabel="Enviar link" pendingLabel="Enviando…">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm text-neutral-300">E-mail</label>
            <input id="email" name="email" type="email" autoComplete="email" required className="field" />
          </div>
        </ActionForm>
      </div>
      <p className="mt-8 text-sm text-neutral-400">
        Lembrou?{" "}
        <Link href="/entrar" className="text-brass-300 underline underline-offset-4">Voltar para o login</Link>
      </p>
    </>
  );
}
