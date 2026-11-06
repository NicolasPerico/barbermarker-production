import { timingSafeEqual } from "node:crypto";
import { handleAsaasWebhook } from "@/server/payments/subscriptions";

export const dynamic = "force-dynamic";

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Webhook do Asaas (configure em Integrações → Webhooks, com o mesmo token de ASAAS_WEBHOOK_TOKEN).
 * 200 = recebido (inclusive repetido); 500 = o Asaas tenta de novo depois.
 */
export async function POST(req: Request) {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
  const got = req.headers.get("asaas-access-token") ?? "";
  if (!expected || !sameSecret(got, expected)) return new Response("unauthorized", { status: 401 });

  let body: Parameters<typeof handleAsaasWebhook>[0];
  try {
    body = await req.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }
  try {
    const r = await handleAsaasWebhook(body);
    return Response.json({ received: true, duplicate: r.duplicate });
  } catch (e) {
    console.error("[webhook asaas]", e);
    return new Response("error", { status: 500 });
  }
}
