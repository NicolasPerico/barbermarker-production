"use client";

import { PASSWORD_RULES } from "@/lib/auth/password";

export function PasswordRules({ value }: { value: string }) {
  return (
    <ul className="mt-2 grid gap-1 text-[13px]" aria-live="polite">
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(value);
        return (
          <li key={r.id} className={ok ? "text-brass-300" : "text-neutral-500"}>
            <span aria-hidden className="mr-2 inline-block w-3">{ok ? "✓" : "•"}</span>
            {r.label}
            <span className="sr-only">{ok ? " — atendido" : " — pendente"}</span>
          </li>
        );
      })}
    </ul>
  );
}
