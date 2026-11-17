"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { logout } from "@/app/actions/auth";

// Atalhos do painel: cada botão mostra só o ícone; ao passar o mouse (ou focar pelo teclado)
// ele se alarga, afasta os vizinhos e troca o ícone pelo nome.
// É a mesma barra em todas as telas fora da barbearia (painel, agendar, meus agendamentos, conta…).
const item =
  "group relative isolate inline-flex h-10 min-w-10 items-center justify-center rounded-full px-2.5 text-sm text-bone " +
  // Aura: brilho radial laranja atrás do botão; em repouso é fraco, no hover cresce e acende.
  "before:pointer-events-none before:absolute before:-inset-1.5 before:-z-10 before:rounded-full before:content-[''] " +
  "before:bg-[radial-gradient(closest-side,rgba(255,117,24,0.5),rgba(255,117,24,0.14)_60%,transparent)] before:blur-md " +
  "before:opacity-40 before:scale-90 before:transition-[opacity,transform] before:duration-500 before:ease-[cubic-bezier(0.22,1,0.36,1)] " +
  "hover:before:opacity-100 hover:before:scale-110 focus-visible:before:opacity-100 focus-visible:before:scale-110 " +
  "transition-[margin,color] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] " +
  "hover:mx-2 hover:text-brass-300 focus-visible:mx-2 focus-visible:text-brass-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brass " +
  "motion-reduce:transition-none motion-reduce:before:transition-none";

// Página atual: ícone laranja e aura acesa.
const activeItem = " text-brass-300 before:opacity-90 before:scale-100";

// A largura anima por colunas de grid (1fr <-> 0fr), que vão até o tamanho real do conteúdo;
// com max-width fixo, nomes curtos abriam num estalo e fechavam com atraso.
const swap =
  "grid transition-[grid-template-columns,opacity] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none";

const iconBox =
  swap + " grid-cols-[1fr] group-hover:grid-cols-[0fr] group-hover:opacity-0 group-focus-visible:grid-cols-[0fr] group-focus-visible:opacity-0";

const labelBox =
  swap + " grid-cols-[0fr] whitespace-nowrap opacity-0 group-hover:grid-cols-[1fr] group-hover:opacity-100 group-focus-visible:grid-cols-[1fr] group-focus-visible:opacity-100";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      {children}
    </svg>
  );
}

const icons = {
  // Tesoura
  agendar: (
    <Icon>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.1 7.6 20 18M8.1 16.4 20 6" />
    </Icon>
  ),
  // Caderneta com espiral
  agendamentos: (
    <Icon>
      <rect x="6" y="3" width="13" height="18" rx="2" />
      <path d="M4 7.5h4M4 12h4M4 16.5h4M11.5 8.5h4M11.5 12h4" />
    </Icon>
  ),
  // Cadeira de barbeiro (painel do profissional)
  profissional: (
    <Icon>
      <path d="M7 4h10v6H7z" />
      <path d="M5 13h14M7 10v3M17 10v3M12 13v5M8 21h8M12 18v3" />
    </Icon>
  ),
  // Sino
  notificacoes: (
    <Icon>
      <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2.5h-15L6 16Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </Icon>
  ),
  // Pessoa do peito para cima
  conta: (
    <Icon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </Icon>
  ),
  // Lojinha com toldo
  admin: (
    <Icon>
      <path d="M4 9l1.5-5h13L20 9" />
      <path d="M4 9a2.67 2.67 0 0 0 5.33 0a2.67 2.67 0 0 0 5.34 0A2.67 2.67 0 0 0 20 9" />
      <path d="M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20" />
    </Icon>
  ),
  // Seta saindo pela porta
  sair: (
    <Icon>
      <path d="M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4" />
      <path d="M14 8l4 4-4 4M18 12H9" />
    </Icon>
  ),
  // Seta entrando pela porta
  entrar: (
    <Icon>
      <path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" />
      <path d="M10 8l4 4-4 4M14 12H5" />
    </Icon>
  ),
};

function Content({ icon, label, badge }: { icon: ReactNode; label: string; badge?: number }) {
  return (
    <>
      <span className={iconBox}>
        <span className="flex min-w-0 items-center overflow-hidden">{icon}</span>
      </span>
      <span className={labelBox}>
        <span className="min-w-0 overflow-hidden">
          <span className="block px-1.5">{label}</span>
        </span>
      </span>
      {!!badge && (
        <span
          aria-hidden
          className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brass px-1 text-[10px] font-bold text-ink"
        >
          {badge > 9 ? "9+" : badge}
        </span>
      )}
    </>
  );
}

type NavLink = { href: string; label: string; icon: keyof typeof icons; badge?: number; exact?: boolean };

export function PanelNav({
  loggedIn = true,
  isPlatformAdmin = false,
  hasShops = false,
  unread = 0,
}: {
  loggedIn?: boolean;
  isPlatformAdmin?: boolean;
  /** Trabalha em alguma barbearia: mostra o atalho para o painel do profissional. */
  hasShops?: boolean;
  unread?: number;
}) {
  const pathname = usePathname();
  const isActive = (l: NavLink) => (l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(`${l.href}/`));

  const links: NavLink[] = loggedIn
    ? [
        { href: "/barbearias", label: "Agendar", icon: "agendar" },
        { href: "/meus-agendamentos", label: "Meus agendamentos", icon: "agendamentos" },
        ...(hasShops ? [{ href: "/painel", label: "Painel do profissional", icon: "profissional" as const, exact: true }] : []),
        { href: "/notificacoes", label: unread ? `Notificações (${unread})` : "Notificações", icon: "notificacoes", badge: unread },
        { href: "/conta", label: "Minha conta", icon: "conta" },
        ...(isPlatformAdmin ? [{ href: "/admin", label: "Administração", icon: "admin" as const }] : []),
      ]
    : [
        { href: "/barbearias", label: "Agendar", icon: "agendar" },
        { href: "/entrar", label: "Entrar", icon: "entrar" },
      ];

  return (
    <nav aria-label="Principal" className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
      {links.map((l) => {
        const active = isActive(l);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={item + (active ? activeItem : "")}
            aria-label={l.label}
            aria-current={active ? "page" : undefined}
          >
            <Content icon={icons[l.icon]} label={l.label} badge={l.badge} />
          </Link>
        );
      })}
      {loggedIn ? (
        <form action={logout} className="flex">
          <button className={item} aria-label="Sair">
            <Content icon={icons.sair} label="Sair" />
          </button>
        </form>
      ) : (
        <Link href="/cadastro" className="btn-primary ml-1 hidden sm:inline-flex">
          Criar conta
        </Link>
      )}
    </nav>
  );
}
