"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import type { ActionState } from "@/lib/form-state";
import { INVITE_MESSAGES } from "@/lib/invite-messages";
import { acceptInvitation } from "@/server/invitations";

export async function acceptInviteAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const token = String(formData.get("token") ?? "");
  if (!user) redirect(`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`);

  const result = await acceptInvitation(token, user);
  if (!result.ok) return { message: INVITE_MESSAGES[result.reason] };
  redirect(`/b/${result.slug}`);
}
