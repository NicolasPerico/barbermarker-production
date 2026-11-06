"use client";

import { useActionState, useState } from "react";
import { register } from "@/app/actions/auth";
import { Field } from "@/components/forms/Field";
import { PasswordRules } from "@/components/forms/PasswordRules";

export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(register, undefined);
  const [password, setPassword] = useState("");
  const e = state?.errors;
  const v = state?.values;

  return (
    <form action={action} className="mt-8 grid gap-5" noValidate>
      {state?.message && (
        <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
          {state.message}
        </p>
      )}
      <input type="hidden" name="next" value={next} />
      <Field label="Nome completo" name="name" errors={e?.name}>
        <input id="name" name="name" autoComplete="name" required className="field" defaultValue={v?.name} />
      </Field>
      <Field label="E-mail" name="email" errors={e?.email}>
        <input id="email" name="email" type="email" autoComplete="email" required className="field" defaultValue={v?.email} />
      </Field>
      <Field label="Telefone com DDD" name="phone" errors={e?.phone}>
        <input id="phone" name="phone" type="tel" autoComplete="tel" placeholder="(41) 99999-9999" required className="field" defaultValue={v?.phone} />
      </Field>
      <div>
        <Field label="Senha" name="password" errors={e?.password}>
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
      <Field label="Confirmar senha" name="confirmPassword" errors={e?.confirmPassword}>
        <input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required className="field" />
      </Field>
      <div>
        <label className="flex items-start gap-3 text-sm text-neutral-300">
          <input type="checkbox" name="acceptTerms" defaultChecked={v?.acceptTerms === "on"} className="mt-0.5 h-4 w-4 shrink-0 accent-[#D9A441]" />
          <span>
            Li e concordo com os{" "}
            <a href="/termos" target="_blank" className="text-brass-300 underline underline-offset-4">Termos de Uso</a> e a{" "}
            <a href="/privacidade" target="_blank" className="text-brass-300 underline underline-offset-4">Política de Privacidade</a>, e declaro ter 18 anos ou mais.
          </span>
        </label>
        {e?.acceptTerms?.map((m) => (
          <p key={m} role="alert" className="mt-1.5 text-[13px] text-red-400">{m}</p>
        ))}
      </div>
      <button type="submit" disabled={pending} className="btn-primary mt-1">
        {pending ? "Criando conta…" : "Criar conta"}
      </button>
    </form>
  );
}
