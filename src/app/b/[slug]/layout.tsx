import { logout } from "@/app/actions/auth";
import { Sidebar, type NavItem } from "@/components/layout/Sidebar";
import { VerifyEmailBanner } from "@/components/layout/VerifyEmailBanner";
import { unreadCount } from "@/lib/notifications";
import { SubscriptionBanner } from "@/components/layout/SubscriptionBanner";
import { requireTenant } from "@/lib/tenant/guard";
import type { PermissionCode } from "@/lib/permissions/catalog";
import type { IconName } from "@/components/ui/Icon";
import { ConsentWall } from "@/components/legal/ConsentWall";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { pendingConsents } from "@/server/privacy";

// O menu só mostra o que a pessoa pode usar, mas isso é conveniência:
// a segurança está em requireTenant(slug, permissão) dentro de cada página e ação.
// anyOf: aparece se a pessoa tiver pelo menos uma das permissões.
const NAV: { href: string; label: string; icon: IconName; section: string; anyOf?: PermissionCode[] }[] = [
  { href: "", label: "Visão geral", icon: "home", section: "Dia a dia" },
  { href: "/agenda", label: "Agenda", icon: "calendar", section: "Dia a dia", anyOf: ["agenda.view"] },
  { href: "/expediente", label: "Expediente", icon: "clock", section: "Dia a dia", anyOf: ["agenda.view", "schedule.manage"] },
  { href: "/vendas", label: "Vendas", icon: "cart", section: "Dia a dia", anyOf: ["sales.view", "sales.create", "sales.finalize"] },
  { href: "/servicos", label: "Serviços", icon: "scissors", section: "Catálogo", anyOf: ["services.manage"] },
  { href: "/produtos", label: "Produtos e estoque", icon: "box", section: "Catálogo", anyOf: ["products.manage", "stock.manage"] },
  { href: "/pagina", label: "Página da barbearia", icon: "store", section: "Catálogo", anyOf: ["shop.settings"] },
  { href: "/financeiro", label: "Financeiro", icon: "wallet", section: "Gestão", anyOf: ["finance.view"] },
  { href: "/relatorios", label: "Relatórios", icon: "chart", section: "Gestão", anyOf: ["finance.view", "reports.view"] },
  { href: "/equipe", label: "Equipe", icon: "users", section: "Gestão", anyOf: ["staff.list"] },
  { href: "/grupos", label: "Grupos", icon: "shield", section: "Gestão", anyOf: ["groups.manage"] },
  { href: "/auditoria", label: "Auditoria", icon: "list", section: "Gestão", anyOf: ["audit.view"] },
  { href: "/plano", label: "Plano e assinatura", icon: "card", section: "Gestão", anyOf: ["billing.view"] },
];

export default async function ShopLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const t = await requireTenant(slug);

  const items: NavItem[] = [
    ...NAV.filter((n) => !n.anyOf || n.anyOf.some((c) => t.can(c))).map((n) => ({
      href: `/b/${slug}${n.href}`,
      label: n.label,
      icon: n.icon,
      section: n.section,
      exact: n.href === "",
    })),
    // Quem trabalha numa barbearia também pode ser cliente de outra.
    { href: "/meus-agendamentos", label: "Meus agendamentos", icon: "ticket", section: "Pessoal" },
    { href: "/conta", label: "Minha conta", icon: "user", section: "Pessoal" },
  ];
  const [unread, pending] = await Promise.all([unreadCount(t.user.id), pendingConsents(t.user.id)]);

  return (
    <div className="lg:flex">
      <Sidebar
        shopName={t.shop.name}
        shopSlug={slug}
        userName={t.user.name}
        items={items}
        unread={unread}
        logoutAction={logout}
      />
      <div className="min-w-0 flex-1 px-5 py-8 lg:px-10">
        {pending.length > 0 ? (
          <ConsentWall pending={pending} />
        ) : (
          <>
            <SubscriptionBanner slug={slug} access={t.access} canSeeBilling={t.can("billing.view")} />
            {!t.user.emailVerifiedAt && <VerifyEmailBanner email={t.user.email} />}
            {children}
          </>
        )}
        <LegalFooter compact />
      </div>
    </div>
  );
}
