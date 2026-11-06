"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";

export function ClientNav({ items }: { items: { href: string; label: string; icon: IconName }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Cliente" className="flex items-center gap-1">
      {items.map((it) => {
        const active = pathname === it.href || pathname.startsWith(`${it.href}/`);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={`group relative inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm transition-all ${
              active ? "bg-brass/15 text-brass-300" : "text-neutral-300 hover:bg-ink-700 hover:text-bone"
            }`}
          >
            <Icon name={it.icon} size={18} className="transition-transform group-hover:scale-110" />
            <span className="hidden sm:inline">{it.label}</span>
            <span
              aria-hidden
              className={`absolute inset-x-4 -bottom-[3px] h-[2px] rounded-full bg-brass transition-all duration-300 ${active ? "opacity-100" : "scale-x-0 opacity-0 group-hover:scale-x-50 group-hover:opacity-60"}`}
            />
          </Link>
        );
      })}
    </nav>
  );
}
