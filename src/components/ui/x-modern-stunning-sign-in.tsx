"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import Link from "next/link";
import localFont from "next/font/local";
import { LogoMark } from "@/components/brand/Logo";
import styles from "./x-modern-stunning-sign-in.module.css";

const headline = localFont({
  src: [
    { path: "./fonts/instrument-serif/InstrumentSerif-Regular.ttf", weight: "400", style: "normal" },
    { path: "./fonts/instrument-serif/InstrumentSerif-Italic.ttf", weight: "400", style: "italic" },
  ],
  display: "swap",
});

/** Cenário adaptado da referência X Modern Sign In, com a identidade BarberMarker. */
export function ModernSignIn({ children }: { children: ReactNode }) {
  const screen = useRef<HTMLElement>(null);
  const grainId = useId();

  useEffect(() => {
    const element = screen.current;
    if (!element) return;
    const preference = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let frame = 0;

    const reset = () => {
      cancelAnimationFrame(frame);
      element.style.setProperty("--lx", "0");
      element.style.setProperty("--ly", "0");
    };
    const move = (event: PointerEvent) => {
      if (!preference.matches || event.pointerType !== "mouse") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = element.getBoundingClientRect();
        const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2;
        const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2;
        element.style.setProperty("--lx", String(Math.min(1, Math.max(-1, x))));
        element.style.setProperty("--ly", String(Math.min(1, Math.max(-1, y))));
      });
    };
    element.addEventListener("pointermove", move, { passive: true });
    element.addEventListener("pointerleave", reset);
    preference.addEventListener("change", reset);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", reset);
      preference.removeEventListener("change", reset);
    };
  }, []);

  return (
    <main ref={screen} className={styles.screen}>
      <div className={styles.scene} aria-hidden="true">
        <div className={styles.floor} />
        <div className={styles.beam}><i /></div>
        <div className={styles.vignette} />
        <svg className={styles.grain}>
          <filter id={grainId}><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves={2} stitchTiles="stitch" /></filter>
          <rect width="100%" height="100%" filter={`url(#${grainId})`} />
        </svg>
      </div>

      <div className={styles.hero} aria-hidden="true">
        <div className={styles.drop}>
          <div className={styles.key}>
            <LogoMark size={152} />
          </div>
        </div>
      </div>

      <div className={styles.content}>
        <h1 className={`${styles.title} ${headline.className}`}>Um novo jeito de <em>barbear</em></h1>
        <div className={styles.form}>{children}</div>
        <nav aria-label="Documentos legais" className={styles.legal}>
          <Link href="/termos">Termos de Uso</Link>
          <Link href="/privacidade">Privacidade</Link>
          <Link href="/cookies">Cookies</Link>
        </nav>
      </div>
      <p className={styles.credit}>NPEX Digital Solutions</p>
    </main>
  );
}

export const Component = ModernSignIn;
