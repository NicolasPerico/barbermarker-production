"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import type { ActionState } from "@/lib/form-state";
import { acceptInvitation } from "@/server/invitations";

const MESSAGES = {
  invalid: "Este convite não existe. Peça um novo ao proprietário.",
  used: "Este convite já foi usado ou cancelado.",
  expired: "Este convite expirou. Peça um novo ao proprietário.",
  wrong_email: "Este convite foi enviado para outro e-mail. Entre com a conta do e-mail convidado.",
  shop_unavailable: "Esta barbearia está indisponível no momento.",
  limit: "A barbearia chegou ao limite de profissionais do plano. Peça ao proprietário para trocar de plano.",
} as const;

export async function acceptInviteAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const token = String(formData.get("token") ?? "");
  if (!user) redirect(`/entrar?next=${encodeURIComponent(`/convite/${token}`)}`);

  const result = await acceptInvitation(token, user);
  if (!result.ok) return { message: MESSAGES[result.reason] };
  redirect(`/b/${result.slug}`);
}
