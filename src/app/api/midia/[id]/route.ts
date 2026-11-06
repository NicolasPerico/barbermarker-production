import { db } from "@/lib/db";

// Imagens públicas da página da barbearia. O id é novo a cada envio: cache de um ano, sem revalidar.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return new Response(null, { status: 404 });
  const m = await db.mediaAsset.findUnique({ where: { id }, select: { mime: true, bytes: true } });
  if (!m) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(m.bytes), {
    headers: {
      "Content-Type": m.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
