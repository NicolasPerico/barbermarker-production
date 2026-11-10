"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/brand/Logo";

/**
 * Tela de carregamento global: aparece por cima da tela atual (que continua visível ao fundo)
 * sempre que o app espera o servidor — ações de formulário (Server Actions), navegação entre telas
 * e formulários de busca. Some quando a resposta termina de chegar.
 *
 * Como sabe que está esperando: observa os fetch do próprio Next (cabeçalhos "Next-Action" e "RSC";
 * pré-carregamentos em segundo plano ficam de fora) e conta até o corpo da resposta acabar.
 * Só aparece depois de 150 ms, para ações rápidas não piscarem a tela.
 */

const SHOW_AFTER_MS = 150;
const GIVE_UP_MS = 25_000; // trava de segurança: nunca prende a tela

function tracked(input: RequestInfo | URL, init?: RequestInit) {
  try {
    const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (h.has("next-router-prefetch")) return false;
    return h.has("next-action") || h.has("rsc");
  } catch {
    return false;
  }
}

let showSignal: ((on: boolean) => void) | null = null;
/** Para quem navega com window.location (raro): mostra a tela até a página trocar. */
export function showGlobalLoader() {
  showSignal?.(true);
}

export function GlobalLoader() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let inflight = 0;
    let manual = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let safety: ReturnType<typeof setTimeout> | undefined;

    const sync = () => {
      const busy = inflight > 0 || manual;
      if (busy) {
        timer ??= setTimeout(() => setVisible(true), SHOW_AFTER_MS);
        safety ??= setTimeout(() => {
          inflight = 0;
          manual = false;
          sync();
        }, GIVE_UP_MS);
      } else {
        clearTimeout(timer);
        clearTimeout(safety);
        timer = safety = undefined;
        setVisible(false);
      }
    };
    showSignal = (on) => {
      manual = on;
      sync();
    };

    const original = window.fetch;
    window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
      if (!tracked(input, init)) return original.call(window, input, init);
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        inflight = Math.max(0, inflight - 1);
        sync();
      };
      inflight++;
      sync();
      try {
        const res = await original.call(window, input, init);
        if (!res.body) {
          done();
          return res;
        }
        // A resposta do Next chega em partes: conta até a última parte, não só até os cabeçalhos.
        const pass = new TransformStream({ flush: done });
        res.body.pipeTo(pass.writable).catch(done);
        const copy = new Response(pass.readable, { status: res.status, statusText: res.statusText, headers: res.headers });
        // O roteador do Next lê url/redirected da resposta original.
        Object.defineProperty(copy, "url", { value: res.url });
        Object.defineProperty(copy, "redirected", { value: res.redirected });
        return copy;
      } catch (e) {
        done();
        throw e;
      }
    } as typeof window.fetch;

    // Formulário comum (GET de busca, por exemplo) troca a página inteira: a tela fica até a nova abrir.
    const onSubmit = (e: SubmitEvent) => {
      setTimeout(() => {
        if (!e.defaultPrevented && (e.target as HTMLFormElement | null)?.target !== "_blank") showSignal?.(true);
      }, 0);
    };
    // Voltar pelo histórico com a página guardada pelo navegador: começa sem a tela.
    const onShow = () => showSignal?.(false);

    document.addEventListener("submit", onSubmit);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.fetch = original;
      showSignal = null;
      clearTimeout(timer);
      clearTimeout(safety);
      document.removeEventListener("submit", onSubmit);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-[100] flex items-center justify-center bg-ink/45 backdrop-blur-[2px] transition-opacity duration-200 ${
        visible ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      {visible && (
        <div role="status" className="bm-pop flex flex-col items-center gap-4">
          <div className="relative h-28 w-28">
            <div className="bm-spin absolute inset-0 rounded-full border-2 border-dashed border-brass/50" />
            <div className="absolute inset-3 rounded-full bg-ink-900/90 shadow-[0_0_40px_rgba(217,164,65,0.25)] ring-1 ring-brass/40" />
            <Scissors className="absolute inset-0 m-auto h-16 w-16 text-brass" />
          </div>
          <div className="flex items-center gap-2 rounded-full bg-ink-900/80 px-3 py-1.5 ring-1 ring-ink-600">
            <LogoMark size={22} />
            <span className="font-display text-sm font-bold tracking-[0.2em] text-bone">BARBERMARKER</span>
          </div>
          <span className="sr-only">Carregando…</span>
        </div>
      )}
    </div>
  );
}

/** Tesoura que abre e fecha: cada metade é uma alavanca que gira em torno do pino central. */
function Scissors({ className = "" }: { className?: string }) {
  const half = (handleY: number, tipY: number) => {
    // A haste encontra a borda do aro na direção do pino, sem formar um cotovelo.
    const dx = 32 - 13;
    const dy = 32 - handleY;
    const distance = Math.hypot(dx, dy);
    const startX = 13 + (dx / distance) * 7;
    const startY = handleY + (dy / distance) * 7;

    return (
      <>
        <circle cx="13" cy={handleY} r="6" fill="none" stroke="currentColor" strokeWidth="3" />
        <path d={`M${startX} ${startY} L32 32 L57 ${tipY}`} fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" />
      </>
    );
  };
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <g className="bm-snip-a">{half(47, 22)}</g>
      <g className="bm-snip-b">{half(17, 42)}</g>
      <circle cx="32" cy="32" r="2.2" fill="#09090B" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
