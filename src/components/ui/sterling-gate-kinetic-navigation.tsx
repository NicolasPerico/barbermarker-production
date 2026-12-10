"use client";

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/brand/Logo";
import gsap from "gsap";
import { CustomEase } from "gsap/CustomEase";
import styles from "./sterling-gate-kinetic-navigation.module.css";

const sections = [
  { label: "Quem somos", title: "Mais tempo para cuidar de quem senta na cadeira.", description: "O BarberMarker conecta clientes, profissionais e a gestão da barbearia. Uma agenda organizada é o ponto de partida para uma rotina mais simples.", detail: "Uma plataforma da NPEX Digital Solutions." },
  { label: "Para clientes", title: "Seu próximo corte começa com um horário.", description: "Encontre uma barbearia, escolha um profissional e acompanhe seus agendamentos em um só lugar.", detail: "Menos troca de mensagens. Mais clareza para se programar." },
  { label: "Para barbearias", title: "A rotina inteira, com espaço para crescer.", description: "Reúna agenda, equipe, estoque e caixa. Organize o trabalho da barbearia sem perder de vista o atendimento.", detail: "Uma visão compartilhada para quem faz a barbearia acontecer." },
  { label: "Tudo conectado", title: "Cada parte da rotina encontra seu lugar.", description: "Do horário marcado ao acompanhamento do negócio, o BarberMarker aproxima o atendimento e a gestão.", detail: "Organização que acompanha o ritmo da sua barbearia." },
  { label: "Comece por aqui", title: "Vamos encontrar seu próximo horário?", description: "Explore as barbearias disponíveis ou crie sua conta para acompanhar seus agendamentos.", detail: "Você também pode fechar este menu e entrar na sua conta." },
];

function AmbientShapes({ index }: { index: number }) {
  return (
    <svg viewBox={index === 3 ? "12.25 11.61 400 400" : "0 0 400 400"} className={index === 3 ? styles.centeredLogo : styles.shapes} aria-hidden="true">
      {index === 0 && <>{[70, 140, 230].map((r) => <circle key={r} data-shape-element cx="250" cy="190" r={r} fill="none" stroke="currentColor" strokeWidth="24" />)}</>}
      {index === 1 && <>{[140, 210, 280].map((y) => <path key={y} data-shape-element d={`M-50 ${y} Q60 ${y - 130} 190 ${y} T450 ${y}`} fill="none" stroke="currentColor" strokeWidth="30" />)}</>}
      {index === 2 && <>{Array.from({ length: 16 }, (_, i) => <circle key={i} data-shape-element cx={70 + (i % 4) * 86} cy={70 + Math.floor(i / 4) * 86} r="15" />)}</>}
      {index === 3 && <g data-shape-element><LogoMark size={400} /></g>}
      {index === 4 && <>{[0, 100, 200].map((x) => <path key={x} data-shape-element d={`M${x - 100} 0L${x + 300} 400`} stroke="currentColor" strokeWidth="36" />)}</>}
    </svg>
  );
}

/** Sterling Gate: navegação cinética adaptada ao Sobre nós do BarberMarker. */
export function Component() {
  const dialogId = useId();
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const closeAnimationRef = useRef<Animation | null>(null);
  const previousOverflow = useRef<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [active, setActive] = useState(0);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    gsap.registerPlugin(CustomEase);
    const ease = CustomEase.create("barbermarker-menu", "0.65,0.01,0.05,0.99");
    const ctx = gsap.context(() => {
      timelineRef.current = gsap.timeline({ paused: true, defaults: { ease }, onReverseComplete: () => {
        dialog.close();
        if (previousOverflow.current !== null) {
          document.body.style.overflow = previousOverflow.current;
          previousOverflow.current = null;
        }
        triggerRef.current?.focus();
      } })
        .fromTo("[data-backdrop]", { xPercent: 101 }, { xPercent: 0, duration: 0.575, stagger: 0.1 })
        .fromTo("[data-nav-text]", { yPercent: 140, rotate: 10 }, { yPercent: 0, rotate: 0, duration: 0.6, stagger: 0.05 }, 0.25)
        .fromTo("[data-menu-fade]", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.04 }, 0.45);
    }, dialog);
    return () => {
      closeAnimationRef.current?.cancel();
      ctx.revert();
      if (previousOverflow.current !== null) document.body.style.overflow = previousOverflow.current;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const timeline = timelineRef.current;
    if (!dialog || !timeline) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finishClose = () => {
      dialog.close();
      closeAnimationRef.current?.cancel();
      timeline.pause(0);
      document.body.style.overflow = previousOverflow.current ?? "";
      previousOverflow.current = null;
      triggerRef.current?.focus();
    };
    if (isMenuOpen) {
      closeAnimationRef.current?.cancel();
      if (previousOverflow.current === null) previousOverflow.current = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      if (!dialog.open) dialog.showModal();
      if (reduce) timeline.progress(1).pause();
      else timeline.timeScale(1).play();
    } else if (dialog.open) {
      timeline.pause();
      if (reduce) {
        finishClose();
      } else {
        // O painel sai inteiro: formas, conteúdo e camadas não ficam para trás.
        const panel = dialog.querySelector<HTMLElement>("[data-menu-panel]");
        if (!panel) return finishClose();
        closeAnimationRef.current = panel.animate(
          [{ transform: "translateX(0)", opacity: 1 }, { transform: "translateX(102%)", opacity: 0 }],
          { duration: 280, easing: "cubic-bezier(0.4,0,1,1)", fill: "forwards" },
        );
        closeAnimationRef.current.onfinish = finishClose;
      }
    }
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen || !dialogRef.current) return;
    const ctx = gsap.context(() => {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        gsap.fromTo("[data-shape-element]", { scale: 0.65, opacity: 0, rotation: -10, transformOrigin: "center" }, { scale: 1, opacity: 1, rotation: 0, duration: 0.55, stagger: 0.035, ease: "power2.out" });
      }
    }, dialogRef.current);
    return () => ctx.revert();
  }, [active, isMenuOpen]);

  const section = sections[active];
  return (
    <>
      <button ref={triggerRef} type="button" className={`${styles.trigger} kinetic-about-trigger`} aria-haspopup="dialog" aria-controls={dialogId} aria-expanded={isMenuOpen} onClick={() => setIsMenuOpen(true)}>
        Sobre nós <span aria-hidden="true">+</span>
      </button>
      <dialog ref={dialogRef} id={dialogId} aria-labelledby={titleId} className={styles.dialog} onCancel={(event) => { event.preventDefault(); setIsMenuOpen(false); }}>
        <button className={styles.overlay} aria-label="Fechar sobre nós" type="button" tabIndex={-1} onClick={() => setIsMenuOpen(false)} />
        <div className={styles.panel} data-menu-panel>
          <div className={`${styles.backdrop} ${styles.first}`} data-backdrop aria-hidden="true" />
          <div className={`${styles.backdrop} ${styles.second}`} data-backdrop aria-hidden="true" />
          <div className={`${styles.backdrop} ${styles.last}`} data-backdrop aria-hidden="true" />
          <div className={styles.content} data-menu-content>
            <header className={styles.header}>
              <button type="button" className={styles.close} onClick={() => setIsMenuOpen(false)} autoFocus>Fechar <span aria-hidden="true">×</span></button>
            </header>
            <h2 id={titleId} className="sr-only">Sobre nós</h2>
            <div className={styles.columns}>
              <nav aria-label="Sobre o BarberMarker" className={styles.navigation}>
                <ul>
                  {sections.map((item, index) => (
                    <li key={item.label}>
                      <button type="button" aria-pressed={active === index} onClick={() => setActive(index)} onFocus={() => setActive(index)} onMouseEnter={() => { if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) setActive(index); }}>
                        <span data-nav-text>{item.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
              <section className={styles.information} aria-label={section.label}>
                <div className={styles.ambient}><AmbientShapes key={active} index={active} /></div>
                <div className={styles.copy} data-menu-fade>
                  <h3>{section.title}</h3>
                  <p>{section.description}</p>
                  <p className={styles.detail}>{section.detail}</p>
                  <div className={styles.actions}>
                    <Link href="/barbearias" className="btn-primary">Encontrar barbearia</Link>
                    <Link href="/cadastro" className="btn-ghost">Criar conta</Link>
                  </div>
                </div>
              </section>
            </div>
            <footer className={styles.footer} data-menu-fade>
              <span>NPEX Digital Solutions</span>
              <Link href="/privacidade">Privacidade</Link>
            </footer>
          </div>
        </div>
      </dialog>
    </>
  );
}
