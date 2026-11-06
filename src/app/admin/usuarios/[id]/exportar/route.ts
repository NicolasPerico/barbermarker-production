import { getCurrentUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { exportUserData } from "@/server/privacy";

export const dynamic = "force-dynamic";

/** Para atender pedido de acesso feito por e-mail ao encarregado: o administrador gera o arquivo e envia ao titular. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getCurrentUser();
  if (!admin?.isPlatformAdmin) return new Response("Não encontrado", { status: 404 });
  const { id } = await params;
  if (!(await db.user.findUnique({ where: { id }, select: { id: true } }))) return new Response("Não encontrado", { status: 404 });
  const data = await exportUserData(id);
  await audit({ action: "lgpd.export_by_admin", resourceType: "User", resourceId: id, actorId: admin.id });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="barbermarker-dados-${id}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
