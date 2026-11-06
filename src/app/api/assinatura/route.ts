import { db } from "@/lib/db";
import { tenantOrNull } from "@/lib/tenant/guard";

export const dynamic = "force-dynamic";

/** Situação leve da cobrança, para a tela do plano perceber um pagamento confirmado sem recarregar à toa. */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("b") ?? "";
  const t = await tenantOrNull(slug, "billing.view");
  if (!t) return Response.json({ error: "not_found" }, { status: 404 });
  const [open, sub] = await Promise.all([
    db.subscriptionInvoice.count({ where: { barbershopId: t.barbershopId, status: "OPEN" } }),
    db.subscription.findUnique({ where: { barbershopId: t.barbershopId }, select: { currentPeriodEnd: true } }),
  ]);
  return Response.json(
    { key: `${open}:${sub?.currentPeriodEnd?.toISOString() ?? ""}` },
    { headers: { "Cache-Control": "no-store" } },
  );
}
