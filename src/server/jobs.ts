import { db } from "@/lib/db";
import { utcParam } from "./sql";
import { processEmailQueue } from "./email-outbox";
import { queueAppointmentReminders } from "./reminders";
import { queueBillingReminders } from "./billing";
import { purgeRateLimits } from "@/lib/auth/rate-limit";
import { syncGatewayPayments } from "./payments/subscriptions";
import { applyRetention } from "./privacy";

/**
 * Tarefas periódicas. Rodar a cada 5 a 15 minutos (cron do provedor chamando /api/cron, ou `npm run jobs`).
 * Cada passo é seguro para rodar em paralelo e de novo.
 */
export async function runScheduledJobs(now = new Date()) {
  const reminders = await queueAppointmentReminders(now);
  // Conciliação antes dos avisos: um pagamento cujo webhook se perdeu já entra antes de avisar atraso.
  const gatewaySynced = await syncGatewayPayments(now).catch((e) => {
    console.error("[jobs] conciliação do gateway", e);
    return 0;
  });
  const billingNotices = await queueBillingReminders(now);
  const purgedRateLimits = await purgeRateLimits(now);
  // LGPD: apaga o que passou do prazo de guarda (sessões antigas, links vencidos, e-mails e avisos velhos…).
  const retention = await applyRetention(now).catch((e) => {
    console.error("[jobs] retenção", e);
    return null;
  });

  // Convites vencidos saem de "pendente" (a tela de equipe e o aceite já tratam, isto só arruma a lista).
  const expiredInvites = await db.$executeRaw`
    UPDATE "Invitation" SET "status" = 'EXPIRED'
     WHERE "status" = 'PENDING' AND "expiresAt" < ${utcParam(now)}`;

  const email = { sent: 0, retry: 0, failed: 0 };
  // Vários lotes por execução, com teto para a requisição não estourar o tempo do provedor.
  for (let i = 0; i < 8; i++) {
    const r = await processEmailQueue(25);
    email.sent += r.sent;
    email.retry += r.retry;
    email.failed += r.failed;
    if (r.sent + r.retry + r.failed < 25) break;
  }

  return { reminders, retention, gatewaySynced, billingNotices, expiredInvites, purgedRateLimits, email };
}
