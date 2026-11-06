"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth/session";

async function me() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/notificacoes");
  return user;
}

/** Marca uma notificação como lida. O filtro por userId impede marcar a de outra pessoa. */
export async function markReadAction(formData: FormData) {
  const user = await me();
  const id = String(formData.get("id") ?? "");
  await db.notification.updateMany({
    where: { id, userId: user.id, channel: "IN_APP", readAt: null },
    data: { readAt: new Date(), status: "READ" },
  });
  revalidatePath("/", "layout");
}

export async function markAllReadAction() {
  const user = await me();
  await db.notification.updateMany({
    where: { userId: user.id, channel: "IN_APP", readAt: null },
    data: { readAt: new Date(), status: "READ" },
  });
  revalidatePath("/", "layout");
}

export async function setEmailPreferenceAction(formData: FormData) {
  const user = await me();
  const notifyByEmail = formData.get("notifyByEmail") === "on";
  if (notifyByEmail !== user.notifyByEmail) {
    await db.user.update({ where: { id: user.id }, data: { notifyByEmail } });
    await audit({
      action: "user.preferences.email",
      resourceType: "User",
      resourceId: user.id,
      actorId: user.id,
      before: { notifyByEmail: user.notifyByEmail },
      after: { notifyByEmail },
    });
  }
  redirect("/notificacoes?salvo=1");
}
