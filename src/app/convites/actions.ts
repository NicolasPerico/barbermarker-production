"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNext } from "@/lib/safe-redirect";
import { acceptInvitationById, declineInvitation } from "@/server/invitations";

/** Aceite pelo painel: a conta precisa ter o e-mail confirmado e ser o mesmo e-mail do convite. */
export async function acceptPendingInviteAction(formData: FormData) {
  const back = safeNext(formData.get("back"));
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=${encodeURIComponent(back)}`);

  const r = await acceptInvitationById(String(formData.get("invitationId") ?? ""), user);
  if (!r.ok) redirect(`${back}${back.includes("?") ? "&" : "?"}convite=${r.reason}`);
  revalidatePath("/painel");
  redirect(`/b/${r.slug}`);
}

export async function declinePendingInviteAction(formData: FormData) {
  const back = safeNext(formData.get("back"));
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar?next=${encodeURIComponent(back)}`);

  await declineInvitation(String(formData.get("invitationId") ?? ""), user);
  revalidatePath(back.split("?")[0]);
  redirect(back.split("?")[0]);
}
