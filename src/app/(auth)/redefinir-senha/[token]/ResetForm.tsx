"use client";

import { useActionState, useState } from "react";
import { resetPasswordAction } from "@/app/actions/account";
import { Field } from "@/components/forms/Field";
import { PasswordRules } from "@/components/forms/PasswordRules";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPasswordAction, undefined);
  const [password, setPassword] = useState("");
  const e = state?.errors;

  return (
    <form action={action} className="mt-8 grid gap-5" noValidate>
      {state?.message && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {state.message}
        </p>
      )}
      <input type="hidden" name="token" value={token} />
      <div>
        <Field label="Nova senha" name="password" errors={e?.password}>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            className="field"
            value={password}
            onChange={(ev) => setPassword(ev.target.value)}
          />
        </Field>
        <PasswordRules value={password} />
      </div>
      <Field label="Confirmar nova senha" name="confirmPassword" errors={e?.confirmPassword}>
        <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required className="field" />
      </Field>
      <button type="submit" disabled={pending} className="btn-primary mt-1">
        {pending ? "Salvando…" : "Salvar nova senha"}
      </button>
    </form>
  );
}
