import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { can } from "@/lib/permissions/resolve";
import type { PermissionCode } from "@/lib/permissions/catalog";
import { accessOf } from "@/lib/billing/access";
import { planAllows } from "@/lib/billing/features";

export type Tenant = Awaited<ReturnType<typeof loadTenant>> & { ok: true };

/**
 * Resolve o acesso a uma barbearia sem redirecionar: usuário, barbearia, vínculo e permissões.
 * `cache` faz layout e página da mesma requisição compartilharem o resultado (uma ida ao banco, não duas).
 */
const loadTenant = cache(async (slug: string) => {
  const user = await getCurrentUser();
  if (!user) return { ok: false as const, reason: "unauthenticated" as const };

  // Barbearia e vínculo em paralelo (o vínculo é achado pelo slug): uma ida e volta ao banco a menos por tela.
  const [shop, membership] = await Promise.all([
    db.barbershop.findUnique({ where: { slug }, include: { subscription: { include: { plan: true } } } }),
    db.membership.findFirst({
      where: { userId: user.id, barbershop: { slug } },
      include: {
        groups: { include: { group: { include: { permissions: { include: { permission: { select: { code: true } } } } } } } },
        overrides: { include: { permission: { select: { code: true } } } },
      },
    }),
  ]);
  if (!shop) return { ok: false as const, reason: "not_found" as const };
  if (!membership && !user.isPlatformAdmin) return { ok: false as const, reason: "not_found" as const };

  const groupCodes = new Set<string>();
  const overrides = new Map<string, boolean>();
  for (const mg of membership?.groups ?? []) {
    for (const gp of mg.group.permissions) groupCodes.add(gp.permission.code);
  }
  for (const o of membership?.overrides ?? []) overrides.set(o.permission.code, o.allow);

  const ctx = {
    isPlatformAdmin: user.isPlatformAdmin,
    role: membership?.role ?? ("PROFESSIONAL" as const),
    membershipActive: membership?.status === "ACTIVE" || user.isPlatformAdmin,
    shopActive: shop.status === "ACTIVE",
    groupCodes,
    overrides,
  };

  // Vínculo suspenso/removido ou barbearia suspensa: não entra em nenhuma tela, nem nas que não pedem permissão.
  if (!ctx.isPlatformAdmin && (!ctx.membershipActive || !ctx.shopActive))
    return { ok: false as const, reason: "not_found" as const };

  // Recursos do plano (financeiro, relatórios, estoque) limitam até o dono; o administrador da plataforma vê tudo.
  const plan = shop.subscription?.plan ?? null;
  const features = plan?.features ?? [];
  const access = accessOf(shop.subscription);

  return {
    ok: true as const,
    user,
    shop,
    membership,
    barbershopId: shop.id,
    plan,
    access,
    can: (code: PermissionCode) => can(ctx, code) && (ctx.isPlatformAdmin || planAllows(features, code)),
  };
});

/** Para rotas de API (route handlers): devolve null em vez de redirecionar. 404 nunca revela se a barbearia existe. */
export async function tenantOrNull(slug: string, permission?: PermissionCode): Promise<Tenant | null> {
  const t = await loadTenant(slug);
  if (!t.ok) return null;
  if (permission && !t.can(permission)) return null;
  return t;
}

/**
 * Porta única de entrada para telas e ações dentro de uma barbearia.
 * Valida, no servidor: usuário autenticado, barbearia, vínculo ativo e (opcionalmente) permissão.
 * O barbershopId devolvido é o único que o código de negócio deve usar nas consultas.
 */
export async function requireTenant(slug: string, permission?: PermissionCode): Promise<Tenant> {
  const t = await loadTenant(slug);
  if (!t.ok) {
    if (t.reason === "unauthenticated") redirect("/entrar");
    notFound();
  }
  if (permission && !t.can(permission)) notFound();
  return t;
}

/**
 * Igual a requireTenant, para AÇÕES que criam ou alteram dados. Barbearia em "somente consulta"
 * (teste ou assinatura vencidos) é mandada para a tela do plano. O administrador da plataforma passa.
 */
export async function requireTenantWrite(slug: string, permission?: PermissionCode): Promise<Tenant> {
  const t = await requireTenant(slug, permission);
  if (!t.access.writable && !t.user.isPlatformAdmin) redirect(`/b/${slug}/plano?bloqueado=1`);
  return t;
}
