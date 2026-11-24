"use client";

import type { ReactNode } from "react";
import { useSelectedLayoutSegment } from "next/navigation";

/** O login tem seu próprio cenário; as demais rotas mantêm o layout de autenticação. */
export function AuthFrame({ children, standard }: { children: ReactNode; standard: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  return segment === "entrar" ? children : standard;
}
