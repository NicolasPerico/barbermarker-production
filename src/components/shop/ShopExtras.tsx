"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";

/** Grade de fotos com visualização em tela cheia (setas do teclado navegam, Esc fecha). */
export function ShopGallery({ images, shopName }: { images: string[]; shopName: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (index !== null && !d.open) d.showModal();
    if (index === null && d.open) d.close();
  }, [index]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => (i === null ? i : (i + 1) % images.length));
      if (e.key === "ArrowLeft") setIndex((i) => (i === null ? i : (i - 1 + images.length) % images.length));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, images.length]);

  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {images.map((src, i) => (
          <li key={src} className={i === 0 ? "col-span-2 row-span-2" : ""}>
            <button type="button" onClick={() => setIndex(i)} className="group block h-full w-full overflow-hidden rounded-xl" aria-label={`Abrir foto ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`${shopName}: foto ${i + 1}`} loading="lazy" className="aspect-square h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} onClose={() => setIndex(null)} onClick={(e) => e.target === dialog.current && setIndex(null)} className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-ink/90" aria-label="Galeria">
        {index !== null && (
          <div className="relative flex h-[100dvh] w-[100vw] items-center justify-center p-4" onClick={(e) => e.target === e.currentTarget && setIndex(null)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[index]} alt={`${shopName}: foto ${index + 1}`} className="bm-pop max-h-full max-w-full rounded-xl object-contain" />
            <button type="button" onClick={() => setIndex(null)} className="absolute right-4 top-4 rounded-full bg-ink-800/90 p-3 text-bone" aria-label="Fechar">
              <Icon name="x" />
            </button>
            {images.length > 1 && (
              <>
                <button type="button" onClick={() => setIndex((index - 1 + images.length) % images.length)} className="absolute left-4 rounded-full bg-ink-800/90 p-3 text-bone" aria-label="Foto anterior">
                  <Icon name="chevronLeft" />
                </button>
                <button type="button" onClick={() => setIndex((index + 1) % images.length)} className="absolute right-4 rounded-full bg-ink-800/90 p-3 text-bone" aria-label="Próxima foto">
                  <Icon name="chevronRight" />
                </button>
                <p className="absolute bottom-5 rounded-full bg-ink-800/90 px-3 py-1 text-sm text-bone">
                  {index + 1} / {images.length}
                </p>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

/** Compartilha a página (menu nativo no celular) ou copia o link. */
export function ShareButton({ title, path }: { title: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* cancelado pelo usuário */
    }
  };
  return (
    <button type="button" onClick={share} className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-ink/50 px-4 py-2.5 text-sm font-semibold backdrop-blur transition-colors hover:border-[var(--accent)]">
      <Icon name={copied ? "check" : "share"} size={17} />
      {copied ? "Link copiado" : "Compartilhar"}
    </button>
  );
}
