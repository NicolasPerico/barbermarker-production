// Movimentações de estoque. Convenção do banco: StockMovement.quantity é o delta com sinal
// (positivo entra, negativo sai), então a soma das movimentações é o estoque.

export const MANUAL_MOVEMENTS = ["ENTRY", "EXIT", "LOSS", "RETURN", "ADJUSTMENT"] as const;
export type ManualMovement = (typeof MANUAL_MOVEMENTS)[number];

export const MOVEMENT_LABEL: Record<string, string> = {
  ENTRY: "Entrada",
  EXIT: "Saída",
  SALE: "Venda",
  ADJUSTMENT: "Ajuste de contagem",
  LOSS: "Perda",
  RETURN: "Devolução",
  TRANSFER: "Transferência",
};

export const MAX_STOCK_QTY = 100_000;

/** Entrada não exige motivo; saída, perda, devolução e ajuste exigem. */
export function needsReason(type: ManualMovement): boolean {
  return type !== "ENTRY";
}

/**
 * Delta de uma movimentação manual. No ajuste, `quantity` é a contagem física (valor absoluto).
 * Devolve null se a quantidade é inválida ou se o estoque ficaria negativo.
 */
export function manualDelta(type: ManualMovement, quantity: number, current: number): number | null {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_STOCK_QTY) return null;
  let delta: number;
  if (type === "ADJUSTMENT") delta = quantity - current;
  else {
    if (quantity === 0) return null;
    delta = type === "ENTRY" || type === "RETURN" ? quantity : -quantity;
  }
  return current + delta < 0 ? null : delta;
}

export type StockLevel = "out" | "low" | "ok";

export function stockLevel(quantity: number, minStock: number): StockLevel {
  if (quantity <= 0) return "out";
  if (quantity <= minStock) return "low";
  return "ok";
}
