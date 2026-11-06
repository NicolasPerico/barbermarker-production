/** Depois desta tentativa sem sucesso o e-mail fica FAILED e aparece para o administrador. */
export const MAX_EMAIL_ATTEMPTS = 5;

/** Um envio preso em SENDING por mais que isto (processo caiu no meio) volta para a fila. */
export const STALE_LOCK_MS = 10 * 60_000;

// 1 min, 5 min, 30 min, 2 h: dá tempo para o provedor voltar sem martelar a API.
const DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000];

/** Espera antes da próxima tentativa, sabendo quantas já foram feitas (1 = falhou a primeira). */
export function retryDelayMs(attemptsMade: number): number {
  const i = Math.min(Math.max(attemptsMade, 1), DELAYS_MS.length) - 1;
  return DELAYS_MS[i];
}

export type FailureOutcome = { status: "PENDING"; nextAttemptAt: Date } | { status: "FAILED" };

/** Erro permanente (endereço recusado, chave inválida) não adianta repetir. */
export function onFailure(attemptsMade: number, permanent: boolean, now: Date): FailureOutcome {
  if (permanent || attemptsMade >= MAX_EMAIL_ATTEMPTS) return { status: "FAILED" };
  return { status: "PENDING", nextAttemptAt: new Date(+now + retryDelayMs(attemptsMade)) };
}
