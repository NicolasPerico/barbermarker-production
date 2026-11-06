"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const KEY = "bm:cookie-notice";

/**
 * Aviso informativo: só usamos cookies essenciais, que não dependem de consentimento (LGPD, art. 7º, V e IX).
 * Por isso não há "aceitar/recusar": é transparência, e some depois de visto.
 */
export function CookieNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(localStorage.getItem(KEY) !== "1");
    } catch {
      setShow(false);
    }
  }, []);
  if (!show) return null;

  const close = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* sem armazenamento: só fecha */
    }
    setShow(false);
  };

  return (
    <div role="region" aria-label="Aviso de cookies" className="no-print bm-fade-up fixed inset-x-3 bottom-3 z-40 mx-auto max-w-xl rounded-2xl border border-ink-600 bg-ink-900/95 p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:left-4">
      <p className="text-sm text-neutral-300">
        Usamos só cookies essenciais: para manter você conectado e lembrar preferências de tela. Nada de publicidade ou rastreamento.{" "}
        <Link href="/cookies" className="text-brass-300 underline underline-offset-4">Saiba mais</Link>
      </p>
      <button type="button" onClick={close} className="btn-primary mt-3 px-4 py-2 text-sm">
        Entendi
      </button>
    </div>
  );
}
