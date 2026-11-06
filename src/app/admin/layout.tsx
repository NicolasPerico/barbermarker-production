import { logout } from "@/app/actions/auth";
import { Sidebar, type NavItem } from "@/components/layout/Sidebar";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { unreadCount } from "@/lib/notifications";
import { ConsentWall } from "@/components/legal/ConsentWall";
import { pendingConsents } from "@/server/privacy";

const NAV: NavItem[] = [
  { href: "/admin", label: "Visão geral", icon: "home", section: "Plataforma", exact: true },
  { href: "/admin/barbearias", label: "Barbearias", icon: "store", section: "Plataforma" },
  { href: "/admin/usuarios", label: "Usuários", icon: "users", section: "Plataforma" },
  { href: "/admin/planos", label: "Planos", icon: "card", section: "Plataforma" },
  { href: "/admin/auditoria", label: "Auditoria", icon: "list", section: "Técnico" },
  { href: "/admin/emails", label: "Fila de e-mails", icon: "mail", section: "Técnico" },
  { href: "/admin/sistema", label: "Sistema", icon: "server", section: "Técnico" },
  { href: "/admin/privacidade", label: "Pedidos LGPD", icon: "shield", section: "Técnico" },
  { href: "/painel", label: "Meu painel", icon: "ticket", section: "Pessoal", exact: true },
  { href: "/conta", label: "Minha conta", icon: "user", section: "Pessoal", exact: true },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePlatformAdmin();
  const pending = await pendingConsents(admin.id);
  return (
    <div className="lg:flex">
      <Sidebar
        shopName="Administração"
        shopSlug=""
        contextLabel="Plataforma"
        homeHref="/admin"
        showPublicLink={false}
        userName={admin.name}
        items={NAV}
        unread={await unreadCount(admin.id)}
        logoutAction={logout}
      />
      <div className="min-w-0 flex-1 px-5 py-8 lg:px-10">{pending.length ? <ConsentWall pending={pending} /> : children}</div>
    </div>
  );
}
