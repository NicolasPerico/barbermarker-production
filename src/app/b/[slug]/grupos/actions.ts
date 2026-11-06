"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import type { ActionState } from "@/lib/form-state";
import { PERMISSION_CODES, type PermissionCode } from "@/lib/permissions/catalog";
import { requireTenantWrite } from "@/lib/tenant/guard";

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");

const groupSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do grupo").max(60),
  description: z.string().trim().max(200).optional(),
});

/** Só códigos que existem no catálogo central; qualquer outro valor é descartado. */
function readCodes(fd: FormData): string[] {
  return [...new Set(fd.getAll("codes").map(String))].filter((c) => PERMISSION_CODES.has(c));
}

async function idsFor(codes: string[]) {
  const rows = await db.permission.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } });
  return rows;
}

export async function createGroupAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "groups.manage");
  const parsed = groupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const codes = readCodes(formData);
  const missing = codes.filter((c) => !t.can(c as PermissionCode));
  if (missing.length) return { message: "Você só pode incluir permissões que você mesmo tem." };

  const perms = await idsFor(codes);
  try {
    const group = await db.permissionGroup.create({
      data: {
        barbershopId: t.barbershopId,
        name: parsed.data.name,
        description: parsed.data.description || null,
        permissions: { create: perms.map((p) => ({ permissionId: p.id })) },
      },
    });
    await audit({
      action: "group.create",
      resourceType: "PermissionGroup",
      resourceId: group.id,
      barbershopId: t.barbershopId,
      actorId: t.user.id,
      after: { name: group.name, codes },
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { errors: { name: ["Já existe um grupo com esse nome"] } };
    throw e;
  }
  revalidatePath(`/b/${slug}/grupos`);
  return { ok: true, message: "Grupo criado." };
}

export async function saveGroupAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "groups.manage");
  const parsed = groupSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  const group = await db.permissionGroup.findFirst({
    where: { id: String(formData.get("groupId") ?? ""), barbershopId: t.barbershopId },
    include: { permissions: { include: { permission: true } } },
  });
  if (!group) notFound();

  const codes = readCodes(formData);
  const oldCodes = new Set(group.permissions.map((p) => p.permission.code));
  // Anti-escalada: só entram permissões novas que você mesmo tem.
  const added = codes.filter((c) => !oldCodes.has(c));
  if (added.some((c) => !t.can(c as PermissionCode)))
    return { message: "Você só pode incluir permissões que você mesmo tem." };

  const perms = await idsFor(codes);
  try {
    await db.$transaction(async (tx) => {
      await tx.permissionGroup.update({
        where: { id: group.id },
        data: { name: parsed.data.name, description: parsed.data.description || null },
      });
      await tx.groupPermission.deleteMany({ where: { groupId: group.id } });
      if (perms.length)
        await tx.groupPermission.createMany({ data: perms.map((p) => ({ groupId: group.id, permissionId: p.id })) });
      await tx.auditLog.create({
        data: {
          barbershopId: t.barbershopId,
          actorId: t.user.id,
          action: "group.update",
          resourceType: "PermissionGroup",
          resourceId: group.id,
          before: { name: group.name, codes: [...oldCodes] },
          after: { name: parsed.data.name, codes },
        },
      });
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { errors: { name: ["Já existe um grupo com esse nome"] } };
    throw e;
  }
  revalidatePath(`/b/${slug}/grupos`);
  return { ok: true, message: "Grupo salvo." };
}

export async function deleteGroupAction(formData: FormData) {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "groups.manage");
  const group = await db.permissionGroup.findFirst({
    where: { id: String(formData.get("groupId") ?? ""), barbershopId: t.barbershopId },
    select: { id: true, name: true },
  });
  if (!group) return;

  await db.permissionGroup.delete({ where: { id: group.id } });
  await audit({
    action: "group.delete",
    resourceType: "PermissionGroup",
    resourceId: group.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    before: { name: group.name },
  });
  revalidatePath(`/b/${slug}/grupos`);
}
