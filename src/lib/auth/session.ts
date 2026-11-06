import { cache } from "react";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { generateToken, hashToken } from "./tokens";

const COOKIE = process.env.SESSION_COOKIE_NAME ?? "bm_session";
const TTL_DAYS = Number(process.env.SESSION_TTL_DAYS ?? 14);

export async function createSession(userId: string) {
  const { token, tokenHash } = generateToken();
  const h = await headers();
  const expiresAt = new Date(Date.now() + TTL_DAYS * 86_400_000);

  await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: h.get("user-agent")?.slice(0, 255),
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim(),
    },
  });

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** `cache`: layout, página e componentes da mesma requisição consultam a sessão uma vez só. */
export const getCurrentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.deletedAt) return null;
  return session.user;
});

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    await db.session.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  jar.delete(COOKIE);
}

/** Revoga todas as sessões do usuário (troca de senha, suspeita de invasão). */
export async function revokeAllSessions(userId: string) {
  await db.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
}
