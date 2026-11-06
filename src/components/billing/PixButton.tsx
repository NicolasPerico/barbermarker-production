"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";

type Pix = { image: string | null; payload: string; expiresAt: string | null };

/** Abre o Pix (QR + copia e cola) de uma fatura, sem sair da tela. */
export function PixButton({ load, amount }: { load: () => Promise<Pix | null>; amount: string }) {
  const [pix, setPix] = useState<Pix | null>(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const openPix = () => {
    setOpen(true);
    if (pix) return;
    setError(false);
    start(async () => {
      const r = await load();
      if (r) setPix(r);
      else setError(true);
    });
  };

  const copy = async () => {
    if (!pix) return;
    try {
      await navigator.clipboard.writeText(pix.payload);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* sem permissão de área de transferência: o campo continua selecionável */
    }
  };

  return (
    <>
      <button type="button" onClick={openPix} className="btn-ghost gap-2">
        <Icon name="pix" size={16} /> Pix
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === ref.current && setOpen(false)}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-ink-600 bg-ink-900 p-0 text-bone backdrop:bg-ink/70"
      >
        {open && (
          <div className="bm-pop p-6 text-center">
            <p className="font-display text-2xl font-bold">Pagar com Pix</p>
            <p className="text-neutral-400">{amount}</p>
            {pending && <div className="mx-auto mt-5 h-52 w-52 animate-pulse rounded-xl bg-ink-800" />}
            {error && <p className="mt-5 text-sm text-red-300">Não foi possível gerar o Pix agora. Use o botão &ldquo;Pagar&rdquo; da fatura.</p>}
            {pix && (
              <>
                {pix.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pix.image} alt="QR Code Pix" className="mx-auto mt-5 h-52 w-52 rounded-xl bg-white p-2" />
                ) : (
                  <p className="mt-5 rounded-xl border border-dashed border-ink-600 p-4 text-sm text-neutral-400">Modo de teste: sem QR Code real.</p>
                )}
                <label className="mt-4 block text-left text-sm text-neutral-300">
                  Pix copia e cola
                  <input readOnly value={pix.payload} onFocus={(e) => e.currentTarget.select()} className="field mt-1.5 font-mono text-xs" />
                </label>
                <button type="button" onClick={copy} className="btn-primary mt-3 w-full gap-2">
                  <Icon name={copied ? "check" : "share"} size={16} /> {copied ? "Copiado" : "Copiar código"}
                </button>
                <p className="mt-3 text-xs text-neutral-500">A confirmação chega em poucos segundos depois de pagar; a tela do plano atualiza sozinha.</p>
              </>
            )}
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost mt-4 w-full">Fechar</button>
          </div>
        )}
      </dialog>
    </>
  );
}

/** Enquanto houver fatura aberta, consulta a situação a cada 15 s e recarrega só quando o pagamento for confirmado. */
export function AutoRefresh({ slug, initial }: { slug: string; initial: string }) {
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return;
      try {
        const r = await fetch(`/api/assinatura?b=${encodeURIComponent(slug)}`, { cache: "no-store" });
        if (r.ok && ((await r.json()) as { key: string }).key !== initial) window.location.reload();
      } catch {
        /* sem rede: tenta no próximo ciclo */
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [slug, initial]);
  return null;
}
