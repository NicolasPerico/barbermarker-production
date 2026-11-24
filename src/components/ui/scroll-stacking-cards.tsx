"use client";

// Adaptado de Project Deck, de Aakash Mehra, para as barbearias do painel.
import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { motion, useMotionValueEvent, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { ArrowUpRight, MapPin, Scissors } from "lucide-react";
import styles from "./scroll-stacking-cards.module.css";

export type ShopCard = {
  name: string;
  location: string;
  role: string;
  url: string;
  image: string | null;
};

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const arrived = (i: number, v: number, count: number) => i === 0 ? 1 : 1 - (1 - clamp((v * Math.max(1, count - 1) - i + 1) / 0.72)) ** 3;
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const getReducedMotion = () => window.matchMedia(reducedMotionQuery).matches;
const getServerReducedMotion = () => false;
const subscribeReducedMotion = (onChange: () => void) => {
  const preference = window.matchMedia(reducedMotionQuery);
  preference.addEventListener("change", onChange);
  return () => preference.removeEventListener("change", onChange);
};

export function ProjectDeck({ projects }: { projects: ShopCard[] }) {
  const ref = useRef<HTMLElement>(null);
  // O snapshot inicial deve coincidir com o servidor; o CSS já respeita a preferência antes da hidratação.
  const reduced = useSyncExternalStore(subscribeReducedMotion, getReducedMotion, getServerReducedMotion);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const progress = useSpring(scrollYProgress, { stiffness: 380, damping: 48, mass: 0.35 });
  const [active, setActive] = useState(0);
  useMotionValueEvent(progress, "change", (v) => {
    let top = 0;
    for (let i = 1; i < projects.length; i++) if (arrived(i, v, projects.length) >= 0.5) top = i;
    setActive((previous) => previous === top ? previous : top);
  });
  const still = reduced || projects.length < 2;

  return (
    <section ref={ref} aria-label="Suas barbearias" className={still ? styles.list : styles.deck}
      style={still ? undefined : { height: `${projects.length * 85 + 15}svh` }}>
      <div className={still ? styles.list : styles.stage}>
        {projects.map((shop, i) => <Card key={shop.url} shop={shop} i={i} count={projects.length} progress={progress} still={!!still} active={active === i} />)}
      </div>
    </section>
  );
}

function Card({ shop, i, count, progress, still, active }: {
  shop: ShopCard; i: number; count: number; progress: MotionValue<number>; still: boolean; active: boolean;
}) {
  const above = (v: number) => {
    let n = 0;
    for (let j = i + 1; j < count; j++) n += arrived(j, v, count);
    return Math.min(3, n);
  };
  const y = useTransform(progress, v => `${(1 - arrived(i, v, count)) * 108 - above(v) * 4}svh`);
  const rotateX = useTransform(progress, v => -(1 - arrived(i, v, count)) * 30 + above(v) * 5);
  const scale = useTransform(progress, v => 0.9 + 0.1 * arrived(i, v, count) - above(v) * 0.045);
  const filter = useTransform(progress, v => `blur(${((1 - arrived(i, v, count)) ** 2 * 10 + above(v) * 0.7).toFixed(2)}px)`);
  const dim = useTransform(progress, v => above(v) * 0.18);

  return (
    <motion.article className={styles.card} aria-label={shop.name} aria-hidden={!still && !active} inert={!still && !active}
      style={still ? undefined : { zIndex: i + 1, y, rotateX, scale, filter }}>
      <div className={styles.photo}>
        {shop.image ? <img src={shop.image} alt={`Ambiente da ${shop.name}`} loading={i < 2 ? "eager" : "lazy"} decoding="async" />
          : <div className={styles.placeholder}><Scissors size={72} strokeWidth={1} /><span>Foto ainda não cadastrada</span></div>}
        <div className={styles.shade} />
        <div className={styles.details}>
          <span className={styles.role}>{shop.role}</span>
          <h2>{shop.name}</h2>
          <p><MapPin size={17} aria-hidden />{shop.location}</p>
        </div>
        <Link href={shop.url} className={styles.visit} aria-label={`Abrir ${shop.name}`}>
          <span>Abrir barbearia</span><span className={styles.arrow}><ArrowUpRight size={22} aria-hidden /></span>
        </Link>
        {!still && <motion.div aria-hidden className={styles.dim} style={{ opacity: dim }} />}
      </div>
    </motion.article>
  );
}
