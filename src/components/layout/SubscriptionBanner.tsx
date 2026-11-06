import Link from "next/link";
import type { Access } from "@/lib/billing/access";

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "UTC" });

/** Aviso no topo das telas da barbearia: teste acabando, pagamento atrasado ou somente consulta. */
export function SubscriptionBanner({ slug, access, canSeeBilling }: { slug: string; access: Access; canSeeBilling: boolean }) {
  let text: string | null = null;
  let tone = "border-brass/40 bg-brass/10 text-brass-300";

  if (access.state === "readonly") {
    text = "Barbearia em modo somente consulta: o prazo da assinatura terminou. Os dados estão salvos, mas novos agendamentos, vendas e cadastros estão bloqueados.";
    tone = "border-red-500/40 bg-red-500/10 text-red-300";
  } else if (access.state === "grace" && access.until) {
    text = `Pagamento da assinatura em atraso. Tudo funciona até ${fmt(access.until)}; depois a barbearia fica só para consulta.`;
    tone = "border-red-500/40 bg-red-500/10 text-red-300";
  } else if (access.state === "trial" && access.until && access.daysLeft !== null && access.daysLeft <= 5) {
    text = `Período de teste termina em ${access.daysLeft === 0 ? "menos de um dia" : `${access.daysLeft} dia(s)`} (${fmt(access.until)}).`;
  }
  if (!text) return null;

  return (
    <div role="status" className={`mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm ${tone}`}>
      <p>{text}</p>
      {canSeeBilling && (
        <Link href={`/b/${slug}/plano`} className="btn-ghost text-sm">Ver plano</Link>
      )}
    </div>
  );
}
