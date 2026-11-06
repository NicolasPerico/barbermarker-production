"use server";

import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { ActionState } from "@/lib/form-state";
import { PERMISSIONS, type PermissionCode } from "@/lib/permissions/catalog";
import { requireTenantWrite } from "@/lib/tenant/guard";
import { createInvitation } from "@/server/invitations";
import { assertProfessionalSlot, PlanLimitError } from "@/server/billing";

type Tenant = Awaited<ReturnType<typeof requireTenantWrite>>;

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");

/** Carrega o vínculo-alvo SEMPRE filtrando pela barbearia do contexto. Outra empresa = 404. */
async function loadTarget(t: Tenant, id: string) {
  const target = await db.membership.findFirst({
    where: { id, barbershopId: t.barbershopId },
    include: { groups: true, overrides: { include: { permission: true } } },
  });
  if (!target) notFound();
  return target;
}

/** Regras comuns: ninguém edita a si mesmo, e proprietários só são mexidos pelo admin da plataforma. */
function blockedReason(t: Tenant, target: { userId: string; role: string }): string | null {
  if (target.userId === t.user.id) return "Você não pode alterar o seu próprio acesso.";
  if (target.role === "OWNER" && !t.user.isPlatformAdmin) return "O acesso de um proprietário não pode ser alterado aqui.";
  return null;
}

// ───────────── Convites ─────────────

const inviteSchema = z.object({ email: z.string().trim().toLowerCase().email("Informe um e-mail válido") });

export async function inviteAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "staff.invite");

  const parsed = inviteSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const groupIds = [...new Set(formData.getAll("groupIds").map(String))];

  // Anti-escalada: não dá para convidar para um grupo com permissões que você mesmo não tem.
  if (groupIds.length) {
    const groups = await db.permissionGroup.findMany({
      where: { id: { in: groupIds }, barbershopId: t.barbershopId },
      include: { permissions: { include: { permission: true } } },
    });
    for (const g of groups) {
      if (g.permissions.some((p) => !t.can(p.permission.code as PermissionCode)))
        return { message: `Você não pode conceder o grupo "${g.name}": ele inclui permissões que você não tem.` };
    }
  }

  const r = await createInvitation({
    barbershopId: t.barbershopId,
    email: parsed.data.email,
    groupIds,
    actorId: t.user.id,
  });
  if (!r.ok) return { message: r.error };

  revalidatePath(`/b/${slug}/equipe`);
  return {
    ok: true,
    message: `Convite enviado para ${parsed.data.email.trim().toLowerCase()}. Se o e-mail não chegar, envie o link abaixo (vale 7 dias).`,
    link: r.url,
  };
}

export async function cancelInvitationAction(formData: FormData) {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "staff.invite");
  const id = String(formData.get("invitationId") ?? "");

  const res = await db.invitation.updateMany({
    where: { id, barbershopId: t.barbershopId, status: "PENDING" },
    data: { status: "CANCELED" },
  });
  if (res.count === 1) {
    await audit({
      action: "staff.invite.cancel",
      resourceType: "Invitation",
      resourceId: id,
      barbershopId: t.barbershopId,
      actorId: t.user.id,
    });
  }
  revalidatePath(`/b/${slug}/equipe`);
}

// ───────────── Grupos e permissões individuais de um integrante ─────────────

export async function saveMemberAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "staff.edit");
  const target = await loadTarget(t, String(formData.get("membershipId") ?? ""));

  const blocked = blockedReason(t, target);
  if (blocked) return { message: blocked };

  // Grupos: todos precisam ser desta barbearia.
  const groupIds = [...new Set(formData.getAll("groupIds").map(String))];
  const groups = await db.permissionGroup.findMany({
    where: { id: { in: groupIds }, barbershopId: t.barbershopId },
    include: { permissions: { include: { permission: true } } },
  });
  if (groups.length !== groupIds.length) return { message: "Grupo inválido." };

  // Permissões individuais: só códigos do catálogo central.
  const catalog = await db.permission.findMany({ select: { id: true, code: true } });
  const idByCode = new Map(catalog.map((p) => [p.code, p.id]));
  const next = new Map<string, boolean>();
  for (const p of PERMISSIONS) {
    const v = formData.get(`perm:${p.code}`);
    if (v === "allow") next.set(p.code, true);
    else if (v === "deny") next.set(p.code, false);
  }

  // Anti-escalada: só concede o que você mesmo tem (vale para grupos novos e permissões liberadas agora).
  const oldGroupIds = new Set(target.groups.map((g) => g.groupId));
  for (const g of groups) {
    if (oldGroupIds.has(g.id)) continue;
    if (g.permissions.some((gp) => !t.can(gp.permission.code as PermissionCode)))
      return { message: `Você não pode conceder o grupo "${g.name}": ele inclui permissões que você não tem.` };
  }
  const oldOverrides = new Map(target.overrides.map((o) => [o.permission.code, o.allow]));
  for (const [code, allow] of next) {
    if (allow && oldOverrides.get(code) !== true && !t.can(code as PermissionCode))
      return { message: `Você não pode liberar "${code}" porque você mesmo não tem essa permissão.` };
  }

  await db.$transaction(async (tx) => {
    await tx.membershipGroup.deleteMany({ where: { membershipId: target.id } });
    if (groupIds.length)
      await tx.membershipGroup.createMany({ data: groupIds.map((groupId) => ({ membershipId: target.id, groupId })) });

    await tx.membershipPermission.deleteMany({ where: { membershipId: target.id } });
    const rows = [...next].flatMap(([code, allow]) =>
      idByCode.has(code) ? [{ membershipId: target.id, permissionId: idByCode.get(code)!, allow }] : [],
    );
    if (rows.length) await tx.membershipPermission.createMany({ data: rows });

    await tx.auditLog.create({
      data: {
        barbershopId: t.barbershopId,
        actorId: t.user.id,
        action: "staff.permissions.update",
        resourceType: "Membership",
        resourceId: target.id,
        before: { groupIds: [...oldGroupIds], overrides: Object.fromEntries(oldOverrides) },
        after: { groupIds, overrides: Object.fromEntries(next) },
      },
    });
  });

  revalidatePath(`/b/${slug}/equipe`);
  return { ok: true, message: "Alterações salvas." };
}

// ───────────── Suspender, reativar, remover ─────────────

const intentSchema = z.enum(["suspend", "reactivate", "remove"]);

export async function memberStatusAction(formData: FormData) {
  const slug = slugOf(formData);
  const intent = intentSchema.parse(formData.get("intent"));
  const t = await requireTenantWrite(slug, intent === "remove" ? "staff.remove" : "staff.edit");
  const target = await loadTarget(t, String(formData.get("membershipId") ?? ""));
  if (blockedReason(t, target)) return;

  const status = intent === "suspend" ? "SUSPENDED" : intent === "reactivate" ? "ACTIVE" : "REMOVED";
  if (target.status === status) return;

  if (status === "ACTIVE") {
    try {
      await assertProfessionalSlot(db, t.barbershopId);
    } catch (e) {
      if (e instanceof PlanLimitError) redirect(`/b/${slug}/plano?limite=professionals`);
      throw e;
    }
  }
  await db.membership.update({ where: { id: target.id }, data: { status } });
  // Remoção revoga acessos individuais e grupos; um novo convite recomeça do zero.
  if (status === "REMOVED") {
    await db.membershipGroup.deleteMany({ where: { membershipId: target.id } });
    await db.membershipPermission.deleteMany({ where: { membershipId: target.id } });
  }
  await audit({
    action: `staff.${intent}`,
    resourceType: "Membership",
    resourceId: target.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    before: { status: target.status },
    after: { status },
  });
  revalidatePath(`/b/${slug}/equipe`);
}
