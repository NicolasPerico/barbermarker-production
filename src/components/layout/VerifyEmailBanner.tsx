"use client";

import { useActionState } from "react";
import { resendVerificationAction } from "@/app/actions/account";

/** Aviso discreto para quem ainda não confirmou o e-mail, com botão para mandar um link novo. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [state, action, pending] = useActionState(resendVerificationAction, undefined);
  return (
    <div role="region" aria-label="Confirmação de e-mail" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-brass/40 bg-brass/10 px-4 py-3 text-sm">
      <p className="text-brass-300" aria-live="polite">
        {state?.message ?? `Confirme seu e-mail (${email}) para receber lembretes e poder recuperar a senha.`}
      </p>
      {!state?.ok && (
        <form action={action}>
          <button disabled={pending} className="btn-ghost text-sm">
            {pending ? "Enviando…" : "Reenviar link"}
          </button>
        </form>
      )}
    </div>
  );
}
