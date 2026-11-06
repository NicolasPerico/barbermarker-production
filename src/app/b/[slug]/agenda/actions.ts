"use server";

import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireTenant } from "@/lib/tenant/guard";
import { safeNext } from "@/lib/safe-redirect";
import { changeStatusByStaff } from "@/server/appointments";

const statusSchema = z.enum(["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELED", "NO_SHOW"]);

export async function appointmentStatusAction(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const t = await requireTenant(slug, "agenda.view");
  const to = statusSchema.safeParse(formData.get("to"));
  if (!to.success) notFound();

  // Com "appointments.manage" mexe em qualquer agendamento da barbearia; sem, só nos próprios.
  const viewAll = t.can("appointments.manage");
  if (!viewAll && !t.membership) notFound();

  const r = await changeStatusByStaff({
    appointmentId: String(formData.get("appointmentId") ?? ""),
    barbershopId: t.barbershopId,
    onlyProfessionalId: viewAll ? null : t.membership!.id,
    to: to.data,
    actorId: t.user.id,
  });

  const back = safeNext(formData.get("back"), `/b/${slug}/agenda`);
  revalidatePath(`/b/${slug}/agenda`);
  if (!r.ok) {
    const u = new URL(back, "http://x");
    u.searchParams.set("erro", r.code);
    redirect(`${u.pathname}${u.search}`);
  }
  redirect(back);
}
