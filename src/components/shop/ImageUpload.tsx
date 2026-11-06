"use client";

import { useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";

type Result = { ok: boolean; message: string };

/**
 * Reduz a foto no próprio navegador antes de enviar (a de celular tem 4–8 MB; a reduzida, 100–400 KB).
 * PNG continua PNG quando é logo (pode ter fundo transparente); o resto vira JPEG.
 */
async function shrink(file: File, maxDim: number, keepPng: boolean) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const png = keepPng && file.type === "image/png";
  if (!png) {
    ctx.fillStyle = "#131316";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, png ? "image/png" : "image/jpeg", 0.85));
  if (!blob) throw new Error("encode");
  return { blob, w, h };
}

async function toForm(file: File, maxDim: number, keepPng: boolean) {
  const { blob, w, h } = await shrink(file, maxDim, keepPng);
  const fd = new FormData();
  fd.set("file", blob, "imagem");
  fd.set("width", String(w));
  fd.set("height", String(h));
  return fd;
}

const SHAPE = {
  circle: "h-28 w-28 rounded-full",
  square: "h-28 w-28 rounded-xl",
  wide: "aspect-[3/1] w-full rounded-xl",
} as const;

export function ImageUpload({
  upload,
  remove,
  src,
  label,
  hint,
  shape = "square",
  maxDim = 1600,
  keepPng = false,
}: {
  upload: (fd: FormData) => Promise<Result>;
  remove?: () => Promise<Result>;
  src: string | null;
  label: string;
  hint?: string;
  shape?: keyof typeof SHAPE;
  maxDim?: number;
  keepPng?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<Result | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    start(async () => {
      try {
        const fd = await toForm(file, maxDim, keepPng);
        setPreview(URL.createObjectURL(fd.get("file") as Blob));
        const r = await upload(fd);
        setMsg(r);
        if (!r.ok) setPreview(null);
      } catch {
        setPreview(null);
        setMsg({ ok: false, message: "Não foi possível ler esta imagem. Tente outra (JPG, PNG ou WebP)." });
      } finally {
        if (input.current) input.current.value = "";
      }
    });
  };

  const shown = preview ?? src;

  return (
    <div className={shape === "wide" ? "grid gap-2" : "flex items-center gap-4"}>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={pending}
        aria-label={`${shown ? "Trocar" : "Enviar"} ${label.toLowerCase()}`}
        className={`group relative shrink-0 overflow-hidden border border-dashed border-ink-600 bg-ink-800 transition-colors hover:border-brass ${SHAPE[shape]}`}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="" className={`h-full w-full object-cover transition-opacity ${pending ? "opacity-50" : ""}`} />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-1 text-neutral-500 group-hover:text-brass-300">
            <Icon name="image" size={26} />
            <span className="text-xs">Enviar</span>
          </span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-ink/60 opacity-0 transition-opacity group-hover:opacity-100">
          <Icon name="upload" className="text-bone" />
        </span>
      </button>
      <div className="min-w-0">
        <p className="font-semibold">{label}</p>
        {hint && <p className="text-sm text-neutral-500">{hint}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn-ghost text-sm" disabled={pending} onClick={() => input.current?.click()}>
            {pending ? "Enviando…" : shown ? "Trocar" : "Escolher imagem"}
          </button>
          {remove && src && !pending && (
            <button
              type="button"
              className="btn-ghost border-red-500/40 text-sm text-red-300 hover:border-red-400 hover:text-red-200"
              onClick={() =>
                start(async () => {
                  setPreview(null);
                  setMsg(await remove());
                })
              }
            >
              Remover
            </button>
          )}
        </div>
        {msg?.message && (
          <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm ${msg.ok ? "text-brass-300" : "text-red-300"}`}>
            {msg.message}
          </p>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} />
    </div>
  );
}

export function GalleryManager({
  items,
  max,
  upload,
  remove,
  move,
}: {
  items: { id: string; src: string }[];
  max: number;
  upload: (fd: FormData) => Promise<Result>;
  remove: (id: string) => Promise<Result>;
  move: (id: string, dir: -1 | 1) => Promise<Result>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  const onFiles = (files: FileList | null) => {
    if (!files?.length) return;
    setMsg(null);
    const list = [...files].slice(0, Math.max(0, max - items.length));
    start(async () => {
      let sent = 0;
      let failed = false;
      for (const f of list) {
        try {
          const r = await upload(await toForm(f, 1600, false));
          if (!r.ok) {
            setMsg(r.message);
            failed = true;
            break;
          }
          sent++;
        } catch {
          setMsg(`Não foi possível ler "${f.name}".`);
          failed = true;
        }
      }
      if (sent && !failed) setMsg(`${sent} foto${sent > 1 ? "s" : ""} enviada${sent > 1 ? "s" : ""}.`);
      if (input.current) input.current.value = "";
    });
  };

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.map((g, i) => (
          <li key={g.id} className="group relative aspect-square overflow-hidden rounded-xl border border-ink-600 bg-ink-800">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={g.src} alt={`Foto ${i + 1} da galeria`} className="h-full w-full object-cover" loading="lazy" />
            <div className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-gradient-to-t from-ink/90 to-transparent p-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              <span className="flex gap-1">
                <button type="button" disabled={pending || i === 0} onClick={() => start(async () => void (await move(g.id, -1)))} className="rounded-md bg-ink-900/80 p-1.5 disabled:opacity-30" aria-label="Mover para a esquerda">
                  <Icon name="chevronLeft" size={16} />
                </button>
                <button type="button" disabled={pending || i === items.length - 1} onClick={() => start(async () => void (await move(g.id, 1)))} className="rounded-md bg-ink-900/80 p-1.5 disabled:opacity-30" aria-label="Mover para a direita">
                  <Icon name="chevronRight" size={16} />
                </button>
              </span>
              <button type="button" disabled={pending} onClick={() => start(async () => void (await remove(g.id)))} className="rounded-md bg-ink-900/80 p-1.5 text-red-300" aria-label="Remover foto">
                <Icon name="trash" size={16} />
              </button>
            </div>
          </li>
        ))}
        {items.length < max && (
          <li>
            <button
              type="button"
              disabled={pending}
              onClick={() => input.current?.click()}
              className="flex aspect-square w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-600 text-neutral-500 transition-colors hover:border-brass hover:text-brass-300"
            >
              <Icon name={pending ? "upload" : "plus"} size={26} className={pending ? "animate-bounce" : ""} />
              <span className="text-sm">{pending ? "Enviando…" : "Adicionar fotos"}</span>
            </button>
          </li>
        )}
      </ul>
      <p className="mt-2 text-sm text-neutral-500">
        {items.length} de {max} fotos. Dica: mostre cortes, barbas e o ambiente. A primeira aparece em destaque.
      </p>
      {msg && <p role="status" className="mt-1 text-sm text-brass-300">{msg}</p>}
      <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => onFiles(e.target.files)} />
    </div>
  );
}
