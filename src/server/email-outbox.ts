import type { Prisma, PrismaClient } from "@prisma/client";
import { after } from "next/server";
import { db } from "@/lib/db";
import type { EmailContent } from "@/lib/email/render";
import { onFailure, STALE_LOCK_MS } from "@/lib/email/retry";
import { getEmailTransport, PermanentEmailError } from "@/lib/email/transport";
import { utcParam } from "./sql";

type Client = Prisma.TransactionClient | PrismaClient;

const SCRUBBED = "[conteúdo removido após o envio]";

export type EnqueueInput = {
  to: string;
  content: EmailContent;
  template: string;
  userId?: string | null;
  barbershopId?: string | null;
  /** Mesmo evento para o mesmo destino não gera dois e-mails (índice único). */
  dedupeKey?: string;
  /** Corpo com link de uso único: apagado do banco quando o envio termina. */
  sensitive?: boolean;
};

/**
 * Grava o e-mail na fila. Chame com o `tx` da transação do evento: se o evento for desfeito, o e-mail também é.
 * O envio acontece depois, em processEmailQueue.
 */
export async function enqueueEmail(client: Client, e: EnqueueInput): Promise<boolean> {
  const r = await client.emailOutbox.createMany({
    data: [
      {
        toEmail: e.to.trim().toLowerCase(),
        subject: e.content.subject,
        textBody: e.content.text,
        htmlBody: e.content.html,
        template: e.template,
        userId: e.userId ?? null,
        barbershopId: e.barbershopId ?? null,
        dedupeKey: e.dedupeKey ?? null,
        sensitive: e.sensitive ?? false,
      },
    ],
    skipDuplicates: true,
  });
  return r.count === 1;
}

type Claimed = { id: string; toEmail: string; subject: string; textBody: string; htmlBody: string; attempts: number; sensitive: boolean };

/**
 * Envia um lote da fila. Pode rodar em vários processos ao mesmo tempo: FOR UPDATE SKIP LOCKED faz cada
 * e-mail ser pego por um só. Um envio preso em SENDING (processo caiu) volta depois de STALE_LOCK_MS;
 * nesse caso raro o destinatário pode receber o e-mail duas vezes (entrega "pelo menos uma vez").
 */
export async function processEmailQueue(limit = 25): Promise<{ sent: number; retry: number; failed: number }> {
  const now = new Date();
  const stale = new Date(+now - STALE_LOCK_MS);
  const rows = await db.$queryRaw<Claimed[]>`
    UPDATE "EmailOutbox"
       SET "status" = 'SENDING', "lockedAt" = ${utcParam(now)}, "attempts" = "attempts" + 1
     WHERE "id" IN (
       SELECT "id" FROM "EmailOutbox"
        WHERE ("status" = 'PENDING' AND "nextAttemptAt" <= ${utcParam(now)})
           OR ("status" = 'SENDING' AND "lockedAt" < ${utcParam(stale)})
        ORDER BY "nextAttemptAt"
        LIMIT ${limit}::int
        FOR UPDATE SKIP LOCKED)
    RETURNING "id", "toEmail", "subject", "textBody", "htmlBody", "attempts", "sensitive"`;

  const result = { sent: 0, retry: 0, failed: 0 };
  if (!rows.length) return result;

  let transport: ReturnType<typeof getEmailTransport> | null = null;
  let configError: unknown = null;
  try {
    transport = getEmailTransport();
  } catch (e) {
    configError = e;
  }

  for (const m of rows) {
    const scrub = m.sensitive ? { textBody: SCRUBBED, htmlBody: SCRUBBED } : {};
    try {
      if (!transport) throw configError;
      const r = await transport.send({ to: m.toEmail, subject: m.subject, text: m.textBody, html: m.htmlBody });
      await db.emailOutbox.updateMany({
        where: { id: m.id, status: "SENDING" },
        data: { status: "SENT", sentAt: new Date(), providerId: r.id ?? null, lastError: null, lockedAt: null, ...scrub },
      });
      result.sent++;
    } catch (e) {
      const outcome = onFailure(m.attempts, e instanceof PermanentEmailError, new Date());
      const lastError = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      await db.emailOutbox.updateMany({
        where: { id: m.id, status: "SENDING" },
        data:
          outcome.status === "FAILED"
            ? { status: "FAILED", lastError, lockedAt: null, ...scrub }
            : { status: "PENDING", nextAttemptAt: outcome.nextAttemptAt, lastError, lockedAt: null },
      });
      if (outcome.status === "FAILED") result.failed++;
      else result.retry++;
    }
  }
  return result;
}

/**
 * Dispara o envio logo depois da resposta da requisição atual (o usuário não espera o provedor de e-mail).
 * Se não houver requisição (script, tarefa agendada), não faz nada: a tarefa agendada envia.
 */
export function kickEmailQueue() {
  try {
    after(async () => {
      try {
        await processEmailQueue();
      } catch (e) {
        console.error("[e-mail] falha ao processar a fila", e);
      }
    });
  } catch {
    // fora do escopo de uma requisição
  }
}
