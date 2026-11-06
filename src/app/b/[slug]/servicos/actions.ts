"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import type { ActionState } from "@/lib/form-state";
import { parseMoneyToCents } from "@/lib/money";
import { requireTenantWrite } from "@/lib/tenant/guard";

const slugOf = (fd: FormData) => String(fd.get("slug") ?? "");

const serviceSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do serviço").max(80),
  description: z.string().trim().max(500).optional(),
  category: z.string().trim().max(40).optional(),
  price: z.string(),
  duration: z.coerce
    .number({ invalid_type_error: "Informe a duração em minutos" })
    .int("A duração precisa ser em minutos inteiros")
    .min(5, "A duração mínima é 5 minutos")
    .max(480, "A duração máxima é 8 horas"),
});

/** Lê e valida o formulário. Profissionais só entram se forem vínculos ativos DESTA barbearia. */
async function readService(fd: FormData, barbershopId: string) {
  const parsed = serviceSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { ok: false as const, state: { errors: parsed.error.flatten().fieldErrors } };

  const priceCents = parseMoneyToCents(parsed.data.price);
  if (priceCents === null) return { ok: false as const, state: { errors: { price: ["Informe um preço válido, como 35,00"] } } };

  const requested = [...new Set(fd.getAll("professionalIds").map(String))];
  const valid = await db.membership.findMany({
    where: { id: { in: requested }, barbershopId, status: "ACTIVE" },
    select: { id: true },
  });
  if (valid.length !== requested.length) return { ok: false as const, state: { message: "Profissional inválido." } };

  return {
    ok: true as const,
    data: {
      name: parsed.data.name,
      description: parsed.data.description || null,
      category: parsed.data.category || null,
      priceCents,
      durationMinutes: parsed.data.duration,
    },
    professionalIds: requested,
  };
}

export async function createServiceAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "services.manage");
  const r = await readService(formData, t.barbershopId);
  if (!r.ok) return r.state;

  const service = await db.service.create({
    data: {
      ...r.data,
      barbershopId: t.barbershopId,
      professionals: { create: r.professionalIds.map((membershipId) => ({ membershipId })) },
    },
  });
  await audit({
    action: "service.create",
    resourceType: "Service",
    resourceId: service.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    after: { ...r.data, professionalIds: r.professionalIds },
  });
  revalidatePath(`/b/${slug}/servicos`);
  return { ok: true, message: "Serviço criado." };
}

export async function saveServiceAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "services.manage");
  const current = await db.service.findFirst({
    where: { id: String(formData.get("serviceId") ?? ""), barbershopId: t.barbershopId },
    include: { professionals: { select: { membershipId: true } } },
  });
  if (!current) notFound();

  const r = await readService(formData, t.barbershopId);
  if (!r.ok) return r.state;

  // Agendamentos já feitos guardam preço e duração próprios (snapshot): mudar aqui não reescreve o histórico.
  await db.$transaction(async (tx) => {
    await tx.service.update({ where: { id: current.id }, data: r.data });
    await tx.serviceProfessional.deleteMany({ where: { serviceId: current.id } });
    if (r.professionalIds.length)
      await tx.serviceProfessional.createMany({
        data: r.professionalIds.map((membershipId) => ({ serviceId: current.id, membershipId })),
      });
    await tx.auditLog.create({
      data: {
        barbershopId: t.barbershopId,
        actorId: t.user.id,
        action: "service.update",
        resourceType: "Service",
        resourceId: current.id,
        before: {
          name: current.name,
          priceCents: current.priceCents,
          durationMinutes: current.durationMinutes,
          professionalIds: current.professionals.map((p) => p.membershipId),
        },
        after: { ...r.data, professionalIds: r.professionalIds },
      },
    });
  });
  revalidatePath(`/b/${slug}/servicos`);
  return { ok: true, message: "Serviço salvo." };
}

export async function toggleServiceAction(formData: FormData) {
  const slug = slugOf(formData);
  const t = await requireTenantWrite(slug, "services.manage");
  const s = await db.service.findFirst({
    where: { id: String(formData.get("serviceId") ?? ""), barbershopId: t.barbershopId },
    select: { id: true, active: true },
  });
  if (!s) return;
  await db.service.update({ where: { id: s.id }, data: { active: !s.active } });
  await audit({
    action: s.active ? "service.deactivate" : "service.activate",
    resourceType: "Service",
    resourceId: s.id,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
  });
  revalidatePath(`/b/${slug}/servicos`);
}
