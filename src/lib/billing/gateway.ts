// Regras puras da cobrança automática (sem banco nem rede), para serem testáveis.

export const onlyDigits = (v: string) => v.replace(/\D/g, "");

export function isValidCpf(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === Number(d[9]) && check(10) === Number(d[10]);
}

export function isValidCnpj(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const check = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const sum = weights.reduce((s, w, i) => s + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return check(12) === Number(d[12]) && check(13) === Number(d[13]);
}

/** CPF ou CNPJ válido, só com dígitos; null se inválido. */
export function normalizeDocument(v: string): string | null {
  const d = onlyDigits(v);
  if (d.length === 11) return isValidCpf(d) ? d : null;
  if (d.length === 14) return isValidCnpj(d) ? d : null;
  return null;
}

export function formatDocument(d: string) {
  return d.length === 11
    ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4")
    : d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
}

/** Situação de um pagamento do gateway → situação da nossa fatura. */
export type InvoiceState = "OPEN" | "PAID" | "VOID";

const PAID = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED", "REFUND_REQUESTED"]);
const VOID = new Set(["REFUNDED", "REFUND_IN_PROGRESS", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL", "DELETED"]);

export function invoiceStateOf(gatewayStatus: string, deleted = false): InvoiceState {
  if (deleted || VOID.has(gatewayStatus)) return "VOID";
  if (PAID.has(gatewayStatus)) return "PAID";
  return "OPEN"; // PENDING, OVERDUE, AWAITING_RISK_ANALYSIS, DUNNING_REQUESTED…
}

export const GATEWAY_STATUS_LABEL: Record<string, string> = {
  PENDING: "Aguardando pagamento",
  OVERDUE: "Vencida",
  AWAITING_RISK_ANALYSIS: "Em análise",
  RECEIVED: "Paga",
  CONFIRMED: "Paga (cartão)",
  RECEIVED_IN_CASH: "Paga",
  REFUNDED: "Estornada",
  REFUND_REQUESTED: "Estorno pedido",
  REFUND_IN_PROGRESS: "Estornando",
  CHARGEBACK_REQUESTED: "Contestada",
  CHARGEBACK_DISPUTE: "Contestada",
  DELETED: "Removida",
};

/** "2026-11-20" em São Paulo (as datas de vencimento do gateway são datas civis brasileiras). */
export function brDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

/**
 * Vencimento da primeira cobrança ao assinar: não cobra antes do que já está pago ou em teste.
 * Teste até 20/11 → vence 20/11; pago até 05/12 → vence 05/12; vencido ou só consulta → hoje.
 */
export function firstDueDate(
  sub: { status: string; trialEndsAt: Date | null; currentPeriodEnd: Date | null },
  now = new Date(),
): string {
  const ends = [now, sub.status === "TRIALING" ? sub.trialEndsAt : null, sub.currentPeriodEnd].filter((d): d is Date => !!d && d >= now);
  const latest = new Date(Math.max(...ends.map(Number)));
  return brDate(latest);
}

/** Data civil "YYYY-MM-DD" → meia-noite UTC (como guardamos e mostramos datas sem hora). */
export const dateOnly = (d: string) => new Date(`${d}T00:00:00Z`);

export const reaisToCents = (v: number) => Math.round(v * 100);
export const centsToReais = (c: number) => Math.round(c) / 100;
