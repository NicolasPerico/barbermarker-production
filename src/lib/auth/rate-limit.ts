// Limitador de taxa por chave (ex.: "login:ip:email").
// Padrão: guardado no PostgreSQL, compartilhado entre todas as instâncias da aplicação.
// RATE_LIMIT_STORE=memory usa um Map local (bom para testes ou uma instância só).
// Se o banco falhar, cai para a memória: continua limitando, só que por instância.

import { createHash } from "node:crypto";
import { db } from "../db"; // relativo: os testes (vitest) não resolvem o alias @/

export type RateResult = { ok: boolean; retryAfterSec: number };

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function memoryRateLimit(key: string, max: number, windowMs: number, now = Date.now()): RateResult {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 50_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    return { ok: true, retryAfterSec: 0 };
  }
  b.count += 1;
  if (b.count > max) return { ok: false, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  return { ok: true, retryAfterSec: 0 };
}

/** A chave pode ter IP e e-mail: no banco vai só o hash. */
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

async function dbRateLimit(key: string, max: number, windowMs: number): Promise<RateResult> {
  const now = new Date();
  const reset = new Date(+now + windowMs);
  const nowSql = now.toISOString();
  const resetSql = reset.toISOString();
  // Uma instrução só, atômica: abre a janela, ou soma 1 na janela vigente.
  const rows = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${hashKey(key)}, 1, (${resetSql}::timestamptz AT TIME ZONE 'UTC'))
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimitBucket"."resetAt" <= (${nowSql}::timestamptz AT TIME ZONE 'UTC') THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= (${nowSql}::timestamptz AT TIME ZONE 'UTC') THEN EXCLUDED."resetAt" ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count", "resetAt"`;
  const r = rows[0];
  if (r.count > max) {
    // Prisma lê "timestamp without time zone" como se fosse UTC, que é como gravamos.
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((+r.resetAt - +now) / 1000)) };
  }
  return { ok: true, retryAfterSec: 0 };
}

export async function rateLimit(key: string, max: number, windowMs: number): Promise<RateResult> {
  if (process.env.RATE_LIMIT_STORE === "memory") return memoryRateLimit(key, max, windowMs);
  try {
    return await dbRateLimit(key, max, windowMs);
  } catch (e) {
    console.error("[rate-limit] banco indisponível, usando memória", e);
    return memoryRateLimit(key, max, windowMs);
  }
}

/** Limpeza das janelas vencidas (tarefa agendada). */
export async function purgeRateLimits(now = new Date()) {
  return db.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "resetAt" < (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
}
