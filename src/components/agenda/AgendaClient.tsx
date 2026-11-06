"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/ui/Icon";

/** Bloco de agendamento no calendário: clique abre os detalhes e ações (renderizados no servidor) numa janela. */
export function AgendaEvent({
  style,
  className,
  title,
  children,
  details,
}: {
  style: React.CSSProperties;
  className: string;
  title: string;
  children: React.ReactNode;
  details: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <>
      <button type="button" style={style} className={className} title={title} onClick={() => setOpen(true)}>
        {children}
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === ref.current && setOpen(false)}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-ink-600 bg-ink-900 p-0 text-bone backdrop:bg-ink/70"
      >
        {open && (
          <div className="bm-pop p-5">
            {details}
            <button type="button" onClick={() => setOpen(false)} className="btn-ghost mt-4 w-full">
              Fechar
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}

/** Guarda a última visão escolhida (lista, calendário, kanban…) para a próxima vez que abrir a agenda. */
export function RememberView({ view }: { view: string }) {
  useEffect(() => {
    document.cookie = `bm_agenda_view=${view}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  }, [view]);
  return null;
}

/** Linha da hora atual no calendário do dia; anda sozinha a cada minuto. */
export function NowLine({ startMin, pxPerMin, nowMin }: { startMin: number; pxPerMin: number; nowMin: number }) {
  const [m, setM] = useState(nowMin);
  useEffect(() => {
    const id = setInterval(() => setM((x) => x + 1), 60_000);
    return () => clearInterval(id);
  }, []);
  const top = (m - startMin) * pxPerMin;
  if (top < 0) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 z-20" style={{ top }}>
      <div className="relative h-px bg-red-400 shadow-[0_0_8px_rgba(248,113,113,.8)]">
        <span className="absolute -left-1 -top-1 h-2 w-2 rounded-full bg-red-400" />
      </div>
    </div>
  );
}

// ───────────── Kanban ─────────────

export type KanbanCard = {
  id: string;
  time: string;
  end: string;
  client: string;
  service: string;
  pro: string | null;
  status: string;
  next: { to: string; label: string; danger: boolean }[];
  notes: string | null;
  whatsapp: string | null;
};

export type KanbanColumn = { key: string; label: string; dropTo: string; statuses: string[]; tone: string };

export function KanbanBoard({
  columns,
  cards,
  slug,
  back,
  action,
}: {
  columns: KanbanColumn[];
  cards: KanbanCard[];
  slug: string;
  back: string;
  action: (fd: FormData) => Promise<void>;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [optimistic, setOptimistic] = useState<Record<string, string>>({});

  // Dados novos do servidor substituem as mudanças otimistas (inclusive quando a mudança foi recusada).
  useEffect(() => setOptimistic({}), [cards]);

  const statusOf = (c: KanbanCard) => optimistic[c.id] ?? c.status;

  const move = (card: KanbanCard, to: string) => {
    if (!card.next.some((n) => n.to === to)) {
      setWarn("Esse movimento não é permitido para este agendamento.");
      setTimeout(() => setWarn(null), 2500);
      return;
    }
    setOptimistic((o) => ({ ...o, [card.id]: to }));
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("appointmentId", card.id);
    fd.set("to", to);
    fd.set("back", back);
    start(() => action(fd));
  };

  return (
    <div aria-busy={pending}>
      <p className="mb-3 text-sm text-neutral-500">Arraste o cartão para outra coluna ou use os botões do cartão.</p>
      {warn && (
        <p role="alert" className="bm-fade-up mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          {warn}
        </p>
      )}
      <div className="bm-scroll -mx-5 flex gap-4 overflow-x-auto px-5 pb-4 lg:mx-0 lg:px-0">
        {columns.map((col) => {
          const list = cards.filter((c) => col.statuses.includes(statusOf(c)));
          const card = cards.find((c) => c.id === dragging);
          const canDrop = !!card && card.next.some((n) => n.to === col.dropTo);
          return (
            <section
              key={col.key}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const c = cards.find((x) => x.id === e.dataTransfer.getData("text/plain"));
                if (c && !col.statuses.includes(statusOf(c))) move(c, col.dropTo);
              }}
              className={`flex min-w-[15rem] flex-1 flex-col rounded-2xl border bg-ink-900/70 transition-all ${
                over === col.key ? (canDrop ? "border-brass bg-brass/5" : "border-red-500/60") : dragging && canDrop ? "border-dashed border-brass/50" : "border-ink-700"
              }`}
            >
              <header className="flex items-center justify-between px-4 py-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className={`h-2.5 w-2.5 rounded-full ${col.tone}`} />
                  {col.label}
                </span>
                <span className="rounded-full bg-ink-700 px-2 text-xs tabular-nums text-neutral-300">{list.length}</span>
              </header>
              <ol className="grid min-h-[120px] content-start gap-2 px-3 pb-3">
                {list.map((c) => (
                  <li
                    key={c.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", c.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(c.id);
                    }}
                    onDragEnd={() => setDragging(null)}
                    className={`bm-fade-up cursor-grab rounded-xl border border-ink-600 bg-ink-800 p-3 shadow-sm transition-all hover:border-ink-500 hover:shadow-lg active:cursor-grabbing ${
                      dragging === c.id ? "rotate-2 opacity-60" : ""
                    }`}
                  >
                    <p className="flex items-center justify-between gap-2">
                      <span className="font-display text-xl font-bold tabular-nums">{c.time}</span>
                      <span className="text-xs text-neutral-500">até {c.end}</span>
                    </p>
                    <p className="mt-0.5 font-semibold">{c.client}</p>
                    <p className="text-sm text-neutral-400">
                      {c.service}
                      {c.pro && ` · ${c.pro}`}
                    </p>
                    {c.notes && <p className="mt-1 line-clamp-2 text-xs text-neutral-500">“{c.notes}”</p>}
                    {(c.next.length > 0 || c.whatsapp) && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {c.whatsapp && (
                          <a href={c.whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp de ${c.client}`} className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/30">
                            <Icon name="whatsapp" size={15} />
                          </a>
                        )}
                        {c.next
                          .filter((n) => !col.statuses.includes(n.to))
                          .map((n) => (
                            <button
                              key={n.to}
                              type="button"
                              disabled={pending}
                              onClick={() => move(c, n.to)}
                              className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                                n.danger ? "border-red-500/40 text-red-300 hover:bg-red-500/10" : "border-ink-600 text-neutral-300 hover:border-brass hover:text-brass-300"
                              }`}
                            >
                              {n.label}
                            </button>
                          ))}
                      </div>
                    )}
                  </li>
                ))}
                {list.length === 0 && <li className="rounded-xl border border-dashed border-ink-700 px-3 py-6 text-center text-xs text-neutral-600">Vazio</li>}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}
