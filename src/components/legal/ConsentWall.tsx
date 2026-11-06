import Link from "next/link";
import { ActionForm } from "@/components/forms/ActionForm";
import { Icon } from "@/components/ui/Icon";
import { LEGAL_DOCS, fmtVersion, type LegalDoc } from "@/lib/legal";
import { acceptConsentAction } from "@/app/conta/actions";

/**
 * Aparece no lugar da tela quando falta aceitar os Termos ou a Política (conta antiga ou versão nova).
 * A pessoa continua na mesma página: aceitou, a tela volta.
 */
export function ConsentWall({ pending }: { pending: LegalDoc[] }) {
  const updated = pending.length < 2;
  return (
    <div className="mx-auto my-10 max-w-xl rounded-3xl border border-brass/40 bg-gradient-to-br from-brass/10 to-ink-900 p-7">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brass/15 text-brass-300">
        <Icon name="shield" size={26} />
      </span>
      <h1 className="mt-4 font-display text-3xl font-bold">{updated ? "Atualizamos um documento" : "Seus dados, suas regras"}</h1>
      <p className="mt-2 text-neutral-300">
        Para continuar usando o BarberMarker, leia e aceite {pending.length > 1 ? "os documentos abaixo" : "a nova versão abaixo"}. Eles
        explicam como tratamos seus dados conforme a LGPD e quais são seus direitos.
      </p>
      <ul className="mt-4 grid gap-2">
        {pending.map((d) => (
          <li key={d}>
            <Link href={LEGAL_DOCS[d].path} target="_blank" className="flex items-center justify-between rounded-xl border border-ink-600 bg-ink-900/60 px-4 py-3 transition-colors hover:border-brass">
              <span>
                <span className="block font-semibold">{LEGAL_DOCS[d].title}</span>
                <span className="text-xs text-neutral-500">versão de {fmtVersion(LEGAL_DOCS[d].version)}</span>
              </span>
              <Icon name="external" size={16} className="text-neutral-400" />
            </Link>
          </li>
        ))}
      </ul>
      <ActionForm action={acceptConsentAction} submitLabel="Aceitar e continuar" pendingLabel="Registrando…" className="mt-5 grid gap-4">
        <label className="flex items-start gap-3 text-sm text-neutral-300">
          <input type="checkbox" name="accept" className="mt-0.5 h-4 w-4 accent-[#D9A441]" />
          Li e concordo com {pending.map((d) => LEGAL_DOCS[d].title).join(" e ")}.
        </label>
      </ActionForm>
      <p className="mt-4 text-xs text-neutral-500">
        Não concorda? Você pode <Link href="/conta#excluir" className="underline">excluir sua conta</Link> ou baixar seus dados antes.
      </p>
    </div>
  );
}
