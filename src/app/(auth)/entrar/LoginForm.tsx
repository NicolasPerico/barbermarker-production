"use client";

import { useActionState } from "react";
import { login } from "@/app/actions/auth";
import { Field } from "@/components/forms/Field";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);

  return (
    <form action={action} className="mt-8 grid gap-5" noValidate>
      {state?.message && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {state.message}
        </p>
      )}
      <input type="hidden" name="next" value={next} />
      <Field label="E-mail" name="email">
        <input id="email" name="email" type="email" autoComplete="email" required className="field" />
      </Field>
      <Field label="Senha" name="password">
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
      </Field>
      <button type="submit" disabled={pending} className="btn-primary mt-1">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
