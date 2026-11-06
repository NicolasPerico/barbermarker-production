import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Verificação do balanceador/monitor: 200 com o banco respondendo, 503 sem ele. Não expõe detalhes. */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
