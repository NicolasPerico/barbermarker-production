import { cache } from "react";
import { db } from "@/lib/db";
import { accessOf } from "@/lib/billing/access";
import { openState } from "@/lib/shop/hours";
import { localTimeOf, todayIn, weekdayOf } from "@/lib/scheduling/time";

/**
 * Dados da página pública de uma barbearia (vitrine + agendamento). `cache`: generateMetadata e a página
 * pedem a mesma coisa na mesma requisição.
 */
export const publicShop = cache(async (slug: string) => {
  const shop = await db.barbershop.findUnique({
    where: { slug },
    include: { hours: { orderBy: { weekday: "asc" } }, subscription: true },
  });
  if (!shop || shop.status !== "ACTIVE") return null;

  const [services, team, stats] = await Promise.all([
    db.service.findMany({
      where: { barbershopId: shop.id, active: true, professionals: { some: { membership: { status: "ACTIVE" } } } },
      orderBy: [{ category: "asc" }, { priceCents: "asc" }, { name: "asc" }],
      select: { id: true, name: true, description: true, category: true, priceCents: true, durationMinutes: true },
    }),
    db.membership.findMany({
      where: { barbershopId: shop.id, status: "ACTIVE", services: { some: { service: { active: true } } } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        displayName: true,
        bio: true,
        photoId: true,
        user: { select: { name: true } },
        services: { select: { serviceId: true } },
      },
    }),
    db.appointment.aggregate({ where: { barbershopId: shop.id, status: "COMPLETED" }, _count: true }),
  ]);

  const now = new Date();
  const today = todayIn(shop.timezone, now);
  return {
    shop,
    services,
    team: team.map((m) => ({
      id: m.id,
      name: m.displayName ?? m.user.name,
      bio: m.bio,
      photoId: m.photoId,
      serviceIds: m.services.map((s) => s.serviceId),
    })),
    completed: stats._count,
    bookable: accessOf(shop.subscription, now).writable,
    open: openState(shop.hours, weekdayOf(today), localTimeOf(now, shop.timezone)),
    weekday: weekdayOf(today),
  };
});

export type PublicShop = NonNullable<Awaited<ReturnType<typeof publicShop>>>;
