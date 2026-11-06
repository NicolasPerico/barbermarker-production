import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { safeNext } from "@/lib/safe-redirect";

export const dynamic = "force-dynamic";

// Painel de notificações (o sino): lista e marca como lida sem sair da tela.
// É rota de API, e não Server Action, para a contagem periódica não acionar a tela de carregamento.

const NO_STORE = { "Cache-Control": "no-store" };
const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

const unreadOf = (userId: string) => db.notification.count({ where: { userId, channel: "IN_APP", readAt: null } });

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (new URL(req.url).searchParams.get("so") === "contagem") {
    return Response.json({ unread: await unreadOf(user.id) }, { headers: NO_STORE });
  }
  const [items, unread] = await Promise.all([
    db.notification.findMany({
      where: { userId: user.id, channel: "IN_APP" },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: { id: true, title: true, body: true, createdAt: true, readAt: true, link: true, barbershop: { select: { name: true } } },
    }),
    unreadOf(user.id),
  ]);
  return Response.json(
    {
      unread,
      items: items.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        createdAt: n.createdAt.toISOString(),
        read: !!n.readAt,
        link: n.link ? safeNext(n.link, "") || null : null,
        shop: n.barbershop?.name ?? null,
      })),
    },
    { headers: NO_STORE },
  );
}

/** Marca uma (id) ou todas (all) como lidas. Só aceita chamadas da própria origem (proteção contra CSRF). */
export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let sameOrigin = site === "same-origin";
  if (!site && origin && host) {
    try {
      sameOrigin = new URL(origin).host === host;
    } catch {
      sameOrigin = false;
    }
  }
  if (!sameOrigin) return Response.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });

  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; all?: unknown };

  const where =
    body.all === true
      ? { userId: user.id, channel: "IN_APP" as const, readAt: null }
      : typeof body.id === "string"
        ? { id: body.id, userId: user.id, channel: "IN_APP" as const, readAt: null }
        : null;
  if (!where) return Response.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });

  await db.notification.updateMany({ where, data: { readAt: new Date(), status: "READ" } });
  return Response.json({ unread: await unreadOf(user.id) }, { headers: NO_STORE });
}
