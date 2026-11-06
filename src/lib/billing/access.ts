// Situação de acesso calculada pelas datas da assinatura, em função pura para ser testável.

export const TRIAL_DAYS = 14;
/** Dias depois do vencimento em que tudo continua funcionando, com aviso. */
export const GRACE_DAYS = 7;

const DAY = 86_400_000;

export type AccessState = "trial" | "active" | "grace" | "readonly";

export type SubscriptionLike = {
  status: "TRIALING" | "ACTIVE" | "CANCELED";
  trialEndsAt: Date | null;
  currentPeriodEnd: Date | null;
  /** Cancelada pelo dono: vale até o fim do período pago, sem carência. */
  cancelAtPeriodEnd?: boolean;
};

export type Access = {
  state: AccessState;
  /** Pode criar e alterar (agenda nova, vendas, equipe, cadastros). Só consulta em "readonly". */
  writable: boolean;
  /** Até quando vale a situação atual (fim do teste, do período ou da carência). */
  until: Date | null;
  /** Dias inteiros até `until` (0 = vence hoje), ou null. */
  daysLeft: number | null;
};

function daysUntil(d: Date, now: Date) {
  return Math.max(0, Math.ceil((+d - +now) / DAY));
}

export function accessOf(sub: SubscriptionLike | null, now: Date = new Date()): Access {
  // Sem assinatura (não deveria acontecer depois da migration): só consulta, para não liberar uso sem plano.
  if (!sub) return { state: "readonly", writable: false, until: null, daysLeft: null };
  if (sub.status === "CANCELED") return { state: "readonly", writable: false, until: null, daysLeft: null };

  // Pagamento registrado durante o teste vale a partir do fim do teste; o maior prazo manda.
  const paidEnd = sub.currentPeriodEnd;
  const trialEnd = sub.status === "TRIALING" ? sub.trialEndsAt : null;

  if (paidEnd && paidEnd > now && (!trialEnd || paidEnd >= trialEnd))
    return { state: "active", writable: true, until: paidEnd, daysLeft: daysUntil(paidEnd, now) };
  if (trialEnd && trialEnd > now) return { state: "trial", writable: true, until: trialEnd, daysLeft: daysUntil(trialEnd, now) };

  const lastEnd = [paidEnd, trialEnd].filter((d): d is Date => !!d).sort((a, b) => +b - +a)[0];
  if (lastEnd && sub.status === "ACTIVE" && !sub.cancelAtPeriodEnd) {
    const graceEnd = new Date(+lastEnd + GRACE_DAYS * DAY);
    if (graceEnd > now) return { state: "grace", writable: true, until: graceEnd, daysLeft: daysUntil(graceEnd, now) };
  }
  return { state: "readonly", writable: false, until: null, daysLeft: null };
}

/**
 * Novo fim de período ao registrar um pagamento de `months` meses.
 * Começa no maior entre agora, o fim do período pago e o fim do teste: pagar adiantado não "perde" dias.
 */
export function extendPeriod(sub: SubscriptionLike, months: number, now: Date = new Date()): { start: Date; end: Date } {
  const candidates = [now, sub.currentPeriodEnd, sub.status === "TRIALING" ? sub.trialEndsAt : null].filter(
    (d): d is Date => !!d,
  );
  const start = new Date(Math.max(...candidates.map(Number)));
  return { start, end: addMonths(start, months) };
}

/** Soma meses mantendo o dia; 31/01 + 1 mês = 28 ou 29/02 (último dia do mês). Em UTC. */
export function addMonths(d: Date, months: number): Date {
  const r = new Date(d);
  const day = r.getUTCDate();
  r.setUTCDate(1);
  r.setUTCMonth(r.getUTCMonth() + months);
  const last = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, 0)).getUTCDate();
  r.setUTCDate(Math.min(day, last));
  return r;
}

export type Limits = { maxProfessionals: number | null; maxAppointmentsPerMonth: number | null; maxProducts: number | null };

/** true quando cabe mais um. Limite nulo = ilimitado. */
export function withinLimit(limit: number | null, current: number, adding = 1): boolean {
  return limit === null || current + adding <= limit;
}

export const ACCESS_LABEL: Record<AccessState, string> = {
  trial: "Período de teste",
  active: "Ativa",
  grace: "Pagamento atrasado",
  readonly: "Somente consulta",
};
