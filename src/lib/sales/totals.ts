// Regras de valor de uma venda. Puras: rodam no servidor (fonte da verdade) e no navegador (só para exibir).

export const PAYMENT_METHODS = ["CASH", "PIX", "DEBIT_CARD", "CREDIT_CARD", "OTHER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  CASH: "Dinheiro",
  PIX: "Pix",
  DEBIT_CARD: "Cartão de débito",
  CREDIT_CARD: "Cartão de crédito",
  OTHER: "Outro",
};

export const MAX_QTY = 999;
export const MAX_ITEMS = 50;
export const MAX_PAYMENTS = 10;
/** Teto por venda (R$ 1 milhão), bem abaixo do limite das colunas inteiras do banco. */
export const MAX_SALE_CENTS = 100_000_000;

export type SaleLine = { unitPriceCents: number; quantity: number };

export const TOTALS_ERRORS = {
  empty: "Adicione pelo menos um serviço ou produto.",
  quantity: `Cada quantidade precisa ser um número inteiro de 1 a ${MAX_QTY}.`,
  discount: "O desconto não pode ser negativo nem maior que o subtotal.",
  surcharge: "O acréscimo não pode ser negativo nem maior que o subtotal.",
  payment_amount: "Cada pagamento precisa ter um valor maior que zero.",
  payment_method: "Forma de pagamento inválida.",
  payment_sum: "A soma dos pagamentos precisa ser igual ao total da venda.",
  payment_count: `Use no máximo ${MAX_PAYMENTS} formas de pagamento.`,
  too_large: "O valor desta venda passa do limite de R$ 1.000.000,00.",
} as const;
export type TotalsError = keyof typeof TOTALS_ERRORS;

export function computeTotals(
  lines: SaleLine[],
  discountCents: number,
  surchargeCents: number,
): { ok: true; subtotalCents: number; totalCents: number } | { ok: false; code: TotalsError } {
  if (lines.length === 0) return { ok: false, code: "empty" };
  if (lines.some((l) => !Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > MAX_QTY))
    return { ok: false, code: "quantity" };
  const subtotalCents = lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0);
  if (subtotalCents > MAX_SALE_CENTS) return { ok: false, code: "too_large" };
  if (!Number.isInteger(discountCents) || discountCents < 0 || discountCents > subtotalCents) return { ok: false, code: "discount" };
  if (!Number.isInteger(surchargeCents) || surchargeCents < 0 || surchargeCents > subtotalCents) return { ok: false, code: "surcharge" };
  const totalCents = subtotalCents - discountCents + surchargeCents;
  if (totalCents > MAX_SALE_CENTS) return { ok: false, code: "too_large" };
  return { ok: true, subtotalCents, totalCents };
}

/** Pagamento dividido: cada parte > 0 e a soma fecha exatamente no total. Venda de valor zero dispensa pagamento. */
export function checkPayments(totalCents: number, payments: { method: string; amountCents: number }[]): TotalsError | null {
  if (payments.length > MAX_PAYMENTS) return "payment_count";
  for (const p of payments) {
    if (!(PAYMENT_METHODS as readonly string[]).includes(p.method)) return "payment_method";
    if (!Number.isInteger(p.amountCents) || p.amountCents <= 0) return "payment_amount";
  }
  const sum = payments.reduce((s, p) => s + p.amountCents, 0);
  return sum === totalCents ? null : "payment_sum";
}
