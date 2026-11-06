"use client";

import { useActionState } from "react";
import type { ActionState } from "@/lib/form-state";

export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Salvando…",
  className = "grid gap-5",
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const fieldErrors = state?.errors ? Object.values(state.errors).flat() : [];

  return (
    <form action={formAction} className={className}>
      {state?.message && (
        <p
          role={state.ok ? "status" : "alert"}
          className={`rounded-md border px-3.5 py-2.5 text-sm ${
            state.ok
              ? "border-brass/40 bg-brass/10 text-brass-300"
              : "border-red-500/40 bg-red-500/10 text-red-300"
          }`}
        >
          {state.message}
        </p>
      )}
      {fieldErrors.map((e) => (
        <p key={e} role="alert" className="text-[13px] text-red-400">
          {e}
        </p>
      ))}
      {state?.link && (
        <div>
          <label htmlFor="invite-link" className="mb-1.5 block text-sm text-neutral-300">
            Link do convite
          </label>
          <input
            id="invite-link"
            readOnly
            value={state.link}
            onFocus={(e) => e.currentTarget.select()}
            className="field"
          />
        </div>
      )}
      {children}
      <button type="submit" disabled={pending} className="btn-primary justify-self-start">
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
