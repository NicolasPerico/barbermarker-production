import type { Prisma } from "@prisma/client";
import { appOrigin } from "@/lib/app-origin";
import { noticeTemplate } from "@/lib/email/templates";
import { enqueueEmail } from "./email-outbox";

type Tx = Prisma.TransactionClient;

export type Notice = {
  userId: string;
  barbershopId?: string | null;
  event: string;
  title: string;
  body: string;
  /** Único por destinatário e evento: a mesma notificação nunca aparece (nem é enviada) duas vezes. */
  dedupeKey: string;
  /** Também manda por e-mail, se a pessoa não desligou os e-mails de agendamento. */
  email?: { cta?: { label: string; path: string } };
  /** Caminho interno aberto ao clicar na notificação. Sem ele, usa o do botão do e-mail. */
  link?: string;
};

/**
 * Único ponto que cria avisos: notificação interna sempre, e-mail quando o evento pede e a pessoa aceita.
 * Roda dentro da transação do evento, então aviso e evento são gravados juntos ou nenhum dos dois.
 * Devolve quantos e-mails entraram na fila (para quem chama decidir se dispara o envio).
 */
export async function notifyUsers(tx: Tx, rows: Notice[]): Promise<number> {
  if (!rows.length) return 0;
  await tx.notification.createMany({
    data: rows.map((r) => ({
      userId: r.userId,
      barbershopId: r.barbershopId ?? null,
      channel: "IN_APP" as const,
      event: r.event,
      title: r.title,
      body: r.body,
      dedupeKey: r.dedupeKey,
      link: r.link ?? r.email?.cta?.path ?? null,
    })),
    skipDuplicates: true,
  });

  const wantsEmail = rows.filter((r) => r.email);
  if (!wantsEmail.length) return 0;

  const users = await tx.user.findMany({
    where: { id: { in: [...new Set(wantsEmail.map((r) => r.userId))] }, notifyByEmail: true, deletedAt: null },
    select: { id: true, name: true, email: true },
  });
  const byId = new Map(users.map((u) => [u.id, u]));
  const origin = await appOrigin();

  let queued = 0;
  for (const r of wantsEmail) {
    const u = byId.get(r.userId);
    if (!u) continue;
    const cta = r.email?.cta && { label: r.email.cta.label, url: `${origin}${r.email.cta.path}` };
    const ok = await enqueueEmail(tx, {
      to: u.email,
      content: noticeTemplate({ name: u.name, title: r.title, body: r.body, cta, prefsUrl: `${origin}/notificacoes` }),
      template: `notice:${r.event}`,
      userId: u.id,
      barbershopId: r.barbershopId,
      dedupeKey: `${r.dedupeKey}:email:${u.id}`,
    });
    if (ok) queued++;
  }
  return queued;
}
