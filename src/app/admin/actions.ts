"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { isUniqueViolation } from "@/lib/db-errors";
import type { ActionState } from "@/lib/form-state";
import { createBarbershop } from "@/server/barbershops";

const createSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da barbearia").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use só letras minúsculas, números e hífens")
    .min(3, "O endereço precisa de pelo menos 3 caracteres")
    .max(40),
  ownerEmail: z.string().trim().toLowerCase().email("Informe um e-mail válido para o proprietário"),
});

export async function createBarbershopAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requirePlatformAdmin();
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  try {
    const r = await createBarbershop({ ...parsed.data, actorId: admin.id });
    revalidatePath("/admin", "layout");
    return {
      ok: true,
      message: r.ownerLinked
        ? "Barbearia criada. O proprietário já foi vinculado."
        : "Barbearia criada. O proprietário ainda não tem conta: o convite foi enviado por e-mail. Se não chegar, envie o link abaixo (vale 7 dias).",
      link: r.inviteLink ?? undefined,
    };
  } catch (e) {
    if (isUniqueViolation(e)) return { errors: { slug: ["Este endereço já está em uso"] } };
    throw e;
  }
}

const statusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]),
});

export async function setBarbershopStatusAction(formData: FormData) {
  const admin = await requirePlatformAdmin();
  const parsed = statusSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;

  const before = await db.barbershop.findUnique({ where: { id: parsed.data.id }, select: { status: true } });
  if (!before || before.status === parsed.data.status) return;

  await db.barbershop.update({ where: { id: parsed.data.id }, data: { status: parsed.data.status } });
  await audit({
    action: "barbershop.status.change",
    resourceType: "Barbershop",
    resourceId: parsed.data.id,
    barbershopId: parsed.data.id,
    actorId: admin.id,
    before: { status: before.status },
    after: { status: parsed.data.status },
  });
  revalidatePath("/admin", "layout");
}
