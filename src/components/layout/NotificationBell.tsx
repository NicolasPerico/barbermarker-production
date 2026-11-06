"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/ui/Icon";

type Item = { id: string; title: string; body: string; createdAt: string; read: boolean; link: string | null; shop: string | null };

const POLL_MS = 60_000;

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86_400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 7 * 86_400) return `há ${Math.floor(s / 86_400)} d`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

/** Sino com contador; abre um painel no canto da tela com as notificações, sem trocar de página. */
export function NotificationBell({ initialUnread, className = "" }: { initialUnread: number; className?: string }) {
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  const [ring, setRing] = useState(false);
  const last = useRef(initialUnread);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const bump = useCallback((n: number) => {
    if (n > last.current) {
      setRing(true);
      setTimeout(() => setRing(false), 1000);
    }
    last.current = n;
    setUnread(n);
  }, []);

  useEffect(() => bump(initialUnread), [initialUnread, bump]);

  // Contagem periódica, só com a aba visível.
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/notificacoes?so=contagem", { cache: "no-store" });
        if (r.ok) bump(((await r.json()) as { unread: number }).unread);
      } catch {
        /* sem rede: tenta de novo no próximo ciclo */
      }
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [bump]);

  const load = useCallback(async () => {
    setError(false);
    try {
      const r = await fetch("/api/notificacoes", { cache: "no-store" });
      if (!r.ok) throw new Error();
      const data = (await r.json()) as { unread: number; items: Item[] };
      setItems(data.items);
      bump(data.unread);
    } catch {
      setError(true);
    }
  }, [bump]);

  useEffect(() => {
    if (!open) return;
    load();
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      buttonRef.current?.focus();
    };
  }, [open, load]);

  const mark = async (body: { id: string } | { all: true }) => {
    setItems((list) => list?.map((n) => ("all" in body || n.id === body.id ? { ...n, read: true } : n)) ?? null);
    try {
      const r = await fetch("/api/notificacoes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (r.ok) bump(((await r.json()) as { unread: number }).unread);
    } catch {
      /* a marcação volta a ser tentada na próxima abertura */
    }
  };

  const openItem = (n: Item) => {
    if (!n.read) mark({ id: n.id });
    if (n.link) {
      setOpen(false);
      router.push(n.link);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notificações, ${unread} não lida${unread > 1 ? "s" : ""}` : "Notificações"}
        className={`group relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink-600 text-neutral-300 transition-all hover:border-brass hover:text-brass-300 active:scale-95 ${className}`}
      >
        <span className={ring ? "bm-ring" : "transition-transform group-hover:rotate-12"}>
          <Icon name="bell" size={19} />
        </span>
        {unread > 0 && (
          <span className="bm-pop absolute -right-1 -top-1 min-w-[20px] rounded-full bg-brass px-1 text-center text-[11px] font-bold leading-5 text-ink ring-2 ring-ink">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>

      {/* Portal: o cabeçalho tem desfoque (backdrop-filter), que prenderia um elemento "fixed" dentro dele. */}
      {open && createPortal(
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="Fechar notificações" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink/50 backdrop-blur-[1px]" />
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Notificações"
            tabIndex={-1}
            className="bm-slide-in absolute right-0 top-0 flex h-full w-full max-w-sm flex-col border-l border-ink-600 bg-ink-900 shadow-2xl outline-none"
          >
            <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
              <div>
                <p className="font-display text-2xl font-bold">Notificações</p>
                <p className="text-sm text-neutral-400">{unread ? `${unread} não lida${unread > 1 ? "s" : ""}` : "Tudo em dia"}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 text-neutral-400 transition-colors hover:bg-ink-700 hover:text-bone" aria-label="Fechar">
                <Icon name="x" />
              </button>
            </div>

            {unread > 0 && (
              <button type="button" onClick={() => mark({ all: true })} className="mx-5 mt-3 self-start text-sm text-brass-300 underline-offset-4 hover:underline">
                Marcar todas como lidas
              </button>
            )}

            <div className="bm-scroll mt-2 flex-1 overflow-y-auto px-3 pb-4">
              {error ? (
                <p className="px-2 py-6 text-sm text-red-300">
                  Não foi possível carregar.{" "}
                  <button type="button" onClick={load} className="underline">Tentar de novo</button>
                </p>
              ) : items === null ? (
                <ul className="grid gap-2 p-2" aria-label="Carregando">
                  {[0, 1, 2].map((i) => (
                    <li key={i} className="h-16 animate-pulse rounded-lg bg-ink-800" />
                  ))}
                </ul>
              ) : items.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-14 text-center text-neutral-400">
                  <Icon name="bell" size={32} className="text-ink-600" />
                  <p>Nenhuma notificação ainda.</p>
                  <p className="text-sm text-neutral-500">Confirmações, cancelamentos, lembretes e avisos aparecem aqui.</p>
                </div>
              ) : (
                <ul className="grid gap-1.5">
                  {items.map((n, i) => (
                    <li key={n.id} className="bm-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 25}ms` }}>
                      <button
                        type="button"
                        onClick={() => openItem(n)}
                        className={`w-full rounded-lg px-3 py-3 text-left transition-colors hover:bg-ink-700 ${n.read ? "" : "bg-ink-800"}`}
                      >
                        <span className="flex items-start gap-2.5">
                          <span aria-hidden className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-brass"}`} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">
                              {n.title}
                              {!n.read && <span className="sr-only"> (não lida)</span>}
                            </span>
                            <span className="block text-sm text-neutral-300">{n.body}</span>
                            <span className="mt-0.5 block text-xs text-neutral-500">
                              {ago(n.createdAt)}
                              {n.shop && ` · ${n.shop}`}
                            </span>
                          </span>
                          {n.link && <Icon name="chevronRight" size={16} className="mt-1 shrink-0 text-neutral-500" />}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Link href="/notificacoes" onClick={() => setOpen(false)} className="border-t border-ink-700 px-5 py-4 text-sm text-neutral-300 transition-colors hover:text-brass-300">
              Ver todas e preferências de e-mail →
            </Link>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
