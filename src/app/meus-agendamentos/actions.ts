"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { cancelByClient } from "@/server/appointments";

export async function cancelMyAppointmentAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/meus-agendamentos");

  // A busca filtra por clientId = usuário logado: não dá para cancelar o agendamento de outra pessoa.
  const r = await cancelByClient({ appointmentId: String(formData.get("appointmentId") ?? ""), clientId: user.id });
  revalidatePath("/meus-agendamentos");
  redirect(r.ok ? "/meus-agendamentos?cancelado=1" : `/meus-agendamentos?erro=${r.code}`);
}
