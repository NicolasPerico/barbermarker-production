"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Logo, LogoMark } from "@/components/brand/Logo";
import { Icon, type IconName } from "@/components/ui/Icon";
import { NotificationBell } from "./NotificationBell";

export type NavItem = { href: string; label: string; icon: IconName; section?: string; exact?: boolean };

const COLLAPSE_KEY = "bm:sidebar-collapsed";

function isActive(pathname: string, it: NavItem) {
  return it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(`${it.href}/`);
}

export function Sidebar({
  shopName,
  shopSlug,
  contextLabel = "Barbearia",
  homeHref,
  showPublicLink = true,
  userName,
  items,
  unread,
  logoutAction,
}: {
  shopName: string;
  shopSlug: string;
  contextLabel?: string;
  homeHref?: string;
  showPublicLink?: boolean;
  userName: string;
  items: NavItem[];
  unread: number;
  logoutAction: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      /* navegador sem armazenamento: menu aberto */
    }
  }, []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1");
      } catch {
        /* ignora */
      }
      return !v;
    });
  };

  const sections: { name?: string; items: NavItem[] }[] = [];
  for (const it of items) {
    const last = sections[sections.length - 1];
    if (last && last.name === it.section) last.items.push(it);
    else sections.push({ name: it.section, items: [it] });
  }

  const nav = (mini: boolean) => (
    <nav aria-label="Principal" className="grid gap-5">
      {sections.map((s, si) => (
        <div key={s.name ?? si} className="grid gap-0.5">
          {s.name &&
            (mini ? (
              <span aria-hidden className="mx-auto mb-1 block h-px w-6 bg-ink-600" />
            ) : (
              <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">{s.name}</p>
            ))}
          {s.items.map((it) => {
            const active = isActive(pathname, it);
            return (
              <Link
                key={it.href}
                href={it.href}
                aria-current={active ? "page" : undefined}
                title={mini ? it.label : undefined}
                className={`group relative flex items-center gap-3 rounded-lg py-2.5 text-[15px] transition-all duration-200 ${
                  mini ? "justify-center px-0" : "px-3"
                } ${active ? "bg-brass/15 text-brass-300" : "text-neutral-300 hover:bg-ink-700 hover:text-bone"}`}
              >
                <span
                  aria-hidden
                  className={`absolute left-0 top-1/2 w-[3px] -translate-y-1/2 rounded-r-full bg-brass shadow-[0_0_10px_rgba(217,164,65,0.7)] transition-all duration-300 ${
                    active ? "h-6 opacity-100" : "h-0 opacity-0 group-hover:h-3 group-hover:opacity-60"
                  }`}
                />
                <Icon
                  name={it.icon}
                  className={`shrink-0 transition-transform duration-200 ${active ? "scale-110" : "group-hover:-rotate-6 group-hover:scale-110"}`}
                />
                {!mini && <span className="truncate transition-transform duration-200 group-hover:translate-x-0.5">{it.label}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const logout = (mini: boolean) => (
    <form action={logoutAction}>
      <button
        title={mini ? "Sair" : undefined}
        className={`group flex w-full items-center gap-3 rounded-lg py-2.5 text-[15px] text-neutral-400 transition-colors hover:bg-red-500/10 hover:text-red-300 ${mini ? "justify-center" : "px-3"}`}
      >
        <Icon name="logout" className="transition-transform group-hover:translate-x-0.5" />
        {!mini && "Sair"}
      </button>
    </form>
  );

  return (
    <>
      {/* Celular e tablet: barra no topo + gaveta lateral */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-ink-700 bg-ink/95 px-4 py-3 backdrop-blur lg:hidden">
        <button
          className="rounded-lg p-2 text-neutral-200 transition-colors hover:bg-ink-700"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label="Abrir menu"
          onClick={() => setOpen(true)}
        >
          <Icon name="menu" />
        </button>
        <span className="flex min-w-0 items-center gap-2">
          <LogoMark size={28} />
          <span className="truncate text-sm font-semibold">{shopName}</span>
        </span>
        <NotificationBell initialUnread={unread} />
      </header>

      {open &&
        createPortal(
        <div className="fixed inset-0 z-40 lg:hidden">
          <button aria-label="Fechar menu" className="absolute inset-0 bg-ink/60 backdrop-blur-[1px]" onClick={() => setOpen(false)} />
          <div
            id="mobile-menu"
            className="bm-slide-left absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-ink-700 bg-ink-900 p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <Logo />
              <button className="rounded-full p-2 text-neutral-400 hover:bg-ink-700" aria-label="Fechar menu" onClick={() => setOpen(false)}>
                <Icon name="x" />
              </button>
            </div>
            <p className="mt-4 truncate rounded-lg border border-ink-600 px-3 py-2 text-sm font-semibold">{shopName}</p>
            <div className="bm-scroll mt-4 min-h-0 flex-1 overflow-y-auto pr-1">{nav(false)}</div>
            <div className="mt-3 border-t border-ink-700 pt-3">
              <p className="truncate px-3 pb-1 text-sm text-neutral-500">{userName}</p>
              {logout(false)}
            </div>
          </div>
        </div>,
          document.body,
        )}

      {/* Computador: menu fixo, rolável, recolhível */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-ink-700 bg-ink-900 py-5 transition-[width] duration-300 lg:flex ${
          collapsed ? "w-[76px] px-3" : "w-64 px-4"
        }`}
      >
        <div className={`flex items-center ${collapsed ? "flex-col gap-3" : "justify-between"}`}>
          <Link href={homeHref ?? `/b/${shopSlug}`} aria-label="Visão geral" className="transition-opacity hover:opacity-80">
            {collapsed ? <LogoMark /> : <Logo />}
          </Link>
          <NotificationBell initialUnread={unread} />
        </div>

        {!collapsed && (
          <div className="mt-6 rounded-lg border border-ink-600 bg-ink-800/60 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-[0.14em] text-neutral-500">{contextLabel}</p>
            <p className="truncate font-semibold">{shopName}</p>
            {showPublicLink && <Link href={`/barbearias/${shopSlug}`} target="_blank" className="mt-0.5 inline-flex items-center gap-1 text-xs text-brass-300 hover:underline">
              Ver página pública <Icon name="external" size={12} />
            </Link>}
          </div>
        )}

        <div className="bm-scroll -mx-1 mt-6 min-h-0 flex-1 overflow-y-auto px-1">{nav(collapsed)}</div>

        <div className="mt-3 grid gap-1 border-t border-ink-700 pt-3">
          {!collapsed && <p className="truncate px-3 text-sm text-neutral-500">{userName}</p>}
          {logout(collapsed)}
          <button
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            className={`flex items-center gap-3 rounded-lg py-2 text-sm text-neutral-500 transition-colors hover:bg-ink-700 hover:text-bone ${collapsed ? "justify-center" : "px-3"}`}
          >
            <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={18} />
            {!collapsed && "Recolher menu"}
          </button>
        </div>
      </aside>
    </>
  );
}
