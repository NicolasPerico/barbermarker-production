import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { audit } from "@/lib/audit";
import { exportUserData } from "@/server/privacy";

export const dynamic = "force-dynamic";

/** Cópia completa dos dados pessoais em JSON (acesso e portabilidade, LGPD art. 18, II e V). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Entre na sua conta para baixar seus dados.", { status: 401 });
  if (!(await rateLimit(`export:${user.id}`, 5, 60 * 60_000)).ok) return new Response("Muitos pedidos. Tente em uma hora.", { status: 429 });

  const data = await exportUserData(user.id);
  await audit({ action: "lgpd.export", resourceType: "User", resourceId: user.id, actorId: user.id });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="barbermarker-meus-dados-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
