"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { rateLimit } from "@/lib/auth/rate-limit";
import { requireTenant } from "@/lib/tenant/guard";
import { db } from "@/lib/db";
import type { ActionState } from "@/lib/form-state";
import { normalizeDocument } from "@/lib/billing/gateway";
import { requestPlanChange } from "@/server/billing";
import { getGateway, type PixCode } from "@/server/payments/gateway";
import { cancelOwnSubscription, changeOwnPlan, simulateFakePayment, startSubscription } from "@/server/payments/subscriptions";

// Tudo aqui funciona mesmo em "somente consulta": é justamente quando a barbearia mais precisa pagar.

/** Contratar, trocar e cancelar é do proprietário (ou do administrador da plataforma). */
async function requireOwner(slug: string) {
  const t = await requireTenant(slug, "billing.view");
  if (t.membership?.role !== "OWNER" && !t.user.isPlatformAdmin) notFound();
  return t;
}

export async function requestPlanAction(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const t = await requireTenant(slug, "billing.view");
  const planId = String(formData.get("planId") ?? "");
  if (!(await rateLimit(`plan-request:${t.barbershopId}`, 5, 60 * 60_000)).ok) redirect(`/b/${slug}/plano?pedido=limite`);
  const ok = await requestPlanChange(t.barbershopId, planId, t.user);
  redirect(`/b/${slug}/plano?pedido=${ok ? "ok" : "erro"}`);
}

export async function startSubscriptionAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = String(formData.get("slug") ?? "");
  const t = await requireOwner(slug);
  const document = normalizeDocument(String(formData.get("document") ?? ""));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const planId = String(formData.get("planId") ?? "");
  if (!document) return { errors: { document: ["CPF ou CNPJ inválido"] } };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return { errors: { email: ["Informe um e-mail válido"] } };
  if (formData.get("terms") !== "on") return { errors: { terms: ["Confirme que leu como funciona a cobrança"] } };
  if (!(await rateLimit(`sub-start:${t.barbershopId}`, 6, 60 * 60_000)).ok) return { message: "Muitas tentativas. Aguarde alguns minutos." };

  const r = await startSubscription({ barbershopId: t.barbershopId, planId, document, email, actorId: t.user.id });
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}`, "layout");
  redirect(`/b/${slug}/plano?assinatura=ok`);
}

export async function changeOwnPlanAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = String(formData.get("slug") ?? "");
  const t = await requireOwner(slug);
  if (!(await rateLimit(`plan-change:${t.barbershopId}`, 10, 60 * 60_000)).ok) return { message: "Muitas trocas seguidas. Aguarde alguns minutos." };
  const r = await changeOwnPlan(t.barbershopId, String(formData.get("planId") ?? ""), t.user.id);
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}`, "layout");
  return {
    ok: true,
    message: r.warnings?.length
      ? `Plano trocado. Acima do novo limite (nada foi apagado, só não dá para cadastrar mais): ${r.warnings.join("; ")}.`
      : "Plano trocado. O novo valor vale a partir da próxima fatura.",
  };
}

export async function cancelSubscriptionAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const slug = String(formData.get("slug") ?? "");
  const t = await requireOwner(slug);
  if (formData.get("confirm") !== "on") return { errors: { confirm: ["Marque a confirmação para cancelar"] } };
  const r = await cancelOwnSubscription(t.barbershopId, t.user.id);
  if (!r.ok) return { message: r.error };
  revalidatePath(`/b/${slug}`, "layout");
  redirect(`/b/${slug}/plano?cancelada=1`);
}

/** Código Pix (copia e cola + QR) de uma fatura aberta desta barbearia. */
export async function pixCodeAction(slug: string, invoiceId: string): Promise<PixCode | null> {
  const t = await requireTenant(slug, "billing.view");
  const inv = await db.subscriptionInvoice.findFirst({
    where: { id: invoiceId, barbershopId: t.barbershopId, status: "OPEN", gatewayPaymentId: { not: null } },
    select: { gatewayPaymentId: true },
  });
  const gw = getGateway();
  if (!inv?.gatewayPaymentId || !gw) return null;
  if (!(await rateLimit(`pix:${t.user.id}`, 20, 10 * 60_000)).ok) return null;
  return gw.pixCode(inv.gatewayPaymentId);
}

export async function simulatePaymentAction(formData: FormData) {
  const slug = String(formData.get("slug") ?? "");
  const t = await requireOwner(slug);
  await simulateFakePayment(t.barbershopId, String(formData.get("invoiceId") ?? ""));
  revalidatePath(`/b/${slug}`, "layout");
  redirect(`/b/${slug}/plano?pago=1`);
}
