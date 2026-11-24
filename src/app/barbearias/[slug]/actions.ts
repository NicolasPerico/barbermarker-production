"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { createAppointment, type BookError } from "@/server/appointments";

export async function bookAction(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const serviceParam = String(formData.get("serviceIds") ?? "");
  const serviceIds = serviceParam.split(",").filter(Boolean);
  const choice = String(formData.get("choice") ?? "");
  const date = String(formData.get("date") ?? "");
  const [time = "", membershipId = ""] = String(formData.get("slot") ?? "").split("|");
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 300) || null;

  const back = (erro: BookError) => {
    const u = new URLSearchParams({ servico: serviceParam, profissional: choice, data: date, erro });
    return `/barbearias/${slug}?${u.toString()}#agendar`;
  };

  const user = await getCurrentUser();
  if (!user) {
    const u = new URLSearchParams({ servico: serviceParam, profissional: choice, data: date });
    redirect(`/entrar?next=${encodeURIComponent(`/barbearias/${slug}?${u.toString()}`)}`);
  }
  if (!(await rateLimit(`book:${user.id}`, 15, 10 * 60_000)).ok) redirect(back("rate"));

  const shop = await db.barbershop.findUnique({ where: { slug }, select: { id: true } });
  if (!shop) redirect("/barbearias");

  const r = await createAppointment({ barbershopId: shop.id, clientId: user.id, serviceIds, membershipId, date, time, notes });
  if (!r.ok) redirect(back(r.code));
  redirect(`/meus-agendamentos?novo=${r.id}`);
}
