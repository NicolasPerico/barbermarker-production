import { db } from "@/lib/db";
import { generateToken } from "@/lib/auth/tokens";
import { DEFAULT_GROUPS } from "@/lib/permissions/defaults";
import { appOrigin } from "@/lib/app-origin";
import { invitationTemplate } from "@/lib/email/templates";
import { enqueueEmail, kickEmailQueue } from "./email-outbox";
import { INVITE_TTL_DAYS, inviteExpiry, inviteUrl } from "./invitations";
import { createTrialSubscription } from "./billing";

/**
 * Cria a barbearia, os grupos padrão e o vínculo do proprietário, tudo numa transação.
 * Se o e-mail do proprietário já tem conta, vira OWNER na hora; senão gera um convite de proprietário.
 */
export async function createBarbershop(input: {
  name: string;
  slug: string;
  ownerEmail: string;
  actorId: string;
}) {
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const permissions = await db.permission.findMany({ select: { id: true, code: true } });
  const idByCode = new Map(permissions.map((p) => [p.code, p.id]));

  const origin = await appOrigin();

  const result = await db.$transaction(async (tx) => {
    const shop = await tx.barbershop.create({ data: { name: input.name, slug: input.slug } });
    await createTrialSubscription(tx, shop.id);

    for (const g of DEFAULT_GROUPS) {
      await tx.permissionGroup.create({
        data: {
          barbershopId: shop.id,
          name: g.name,
          description: g.description,
          permissions: {
            create: g.codes
              .filter((c) => idByCode.has(c))
              .map((c) => ({ permissionId: idByCode.get(c)! })),
          },
        },
      });
    }

    const owner = await tx.user.findUnique({ where: { email: ownerEmail }, select: { id: true } });
    let inviteToken: string | null = null;

    if (owner) {
      await tx.membership.create({ data: { userId: owner.id, barbershopId: shop.id, role: "OWNER" } });
    } else {
      const { token, tokenHash } = generateToken();
      const inv = await tx.invitation.create({
        data: {
          barbershopId: shop.id,
          email: ownerEmail,
          role: "OWNER",
          tokenHash,
          invitedById: input.actorId,
          expiresAt: inviteExpiry(),
        },
      });
      inviteToken = token;
      await enqueueEmail(tx, {
        to: ownerEmail,
        content: invitationTemplate({ shopName: input.name, role: "OWNER", url: inviteUrl(origin, token), days: INVITE_TTL_DAYS }),
        template: "invitation",
        barbershopId: shop.id,
        dedupeKey: `invite:${inv.id}`,
        sensitive: true,
      });
    }

    await tx.auditLog.create({
      data: {
        barbershopId: shop.id,
        actorId: input.actorId,
        action: "barbershop.create",
        resourceType: "Barbershop",
        resourceId: shop.id,
        after: { name: input.name, slug: input.slug, ownerEmail, ownerLinked: !!owner },
      },
    });

    return { shop, inviteToken, inviteLink: inviteToken ? inviteUrl(origin, inviteToken) : null, ownerLinked: !!owner };
  });
  if (result.inviteToken) kickEmailQueue();
  return result;
}
