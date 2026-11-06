import { describe, expect, it } from "vitest";
import { checkPayments, computeTotals } from "./totals";
import { manualDelta, stockLevel } from "../stock";

const corteEPomada = [
  { unitPriceCents: 4500, quantity: 1 },
  { unitPriceCents: 3000, quantity: 2 },
];

describe("totais da venda", () => {
  it("soma serviço e produtos", () => {
    expect(computeTotals(corteEPomada, 0, 0)).toEqual({ ok: true, subtotalCents: 10500, totalCents: 10500 });
  });
  it("aplica desconto e acréscimo", () => {
    expect(computeTotals(corteEPomada, 500, 200)).toEqual({ ok: true, subtotalCents: 10500, totalCents: 10200 });
  });
  it("recusa venda vazia, quantidade inválida e desconto maior que o subtotal", () => {
    expect(computeTotals([], 0, 0)).toEqual({ ok: false, code: "empty" });
    expect(computeTotals([{ unitPriceCents: 100, quantity: 0 }], 0, 0)).toEqual({ ok: false, code: "quantity" });
    expect(computeTotals([{ unitPriceCents: 100, quantity: 1.5 }], 0, 0)).toEqual({ ok: false, code: "quantity" });
    expect(computeTotals(corteEPomada, 10501, 0)).toEqual({ ok: false, code: "discount" });
    expect(computeTotals(corteEPomada, -1, 0)).toEqual({ ok: false, code: "discount" });
  });
  it("recusa valor acima do teto (protege as colunas inteiras do banco)", () => {
    expect(computeTotals([{ unitPriceCents: 100_000_000, quantity: 2 }], 0, 0)).toEqual({ ok: false, code: "too_large" });
  });
});

describe("pagamento dividido", () => {
  it("aceita Pix + dinheiro fechando o total", () => {
    expect(checkPayments(10500, [{ method: "PIX", amountCents: 8000 }, { method: "CASH", amountCents: 2500 }])).toBeNull();
  });
  it("recusa soma diferente, valor zero e forma desconhecida", () => {
    expect(checkPayments(10500, [{ method: "PIX", amountCents: 10000 }])).toBe("payment_sum");
    expect(checkPayments(10500, [{ method: "PIX", amountCents: 10500 }, { method: "CASH", amountCents: 0 }])).toBe("payment_amount");
    expect(checkPayments(100, [{ method: "BOLETO", amountCents: 100 }])).toBe("payment_method");
  });
  it("venda de valor zero não exige pagamento", () => {
    expect(checkPayments(0, [])).toBeNull();
  });
});

describe("estoque", () => {
  it("entrada soma, saída e perda subtraem", () => {
    expect(manualDelta("ENTRY", 10, 5)).toBe(10);
    expect(manualDelta("LOSS", 2, 5)).toBe(-2);
    expect(manualDelta("RETURN", 1, 0)).toBe(1);
  });
  it("ajuste usa a contagem física", () => {
    expect(manualDelta("ADJUSTMENT", 7, 10)).toBe(-3);
    expect(manualDelta("ADJUSTMENT", 0, 4)).toBe(-4);
  });
  it("nunca deixa o estoque negativo", () => {
    expect(manualDelta("EXIT", 6, 5)).toBeNull();
    expect(manualDelta("ENTRY", 0, 5)).toBeNull();
    expect(manualDelta("ENTRY", -3, 5)).toBeNull();
  });
  it("classifica o nível", () => {
    expect(stockLevel(0, 3)).toBe("out");
    expect(stockLevel(3, 3)).toBe("low");
    expect(stockLevel(4, 3)).toBe("ok");
  });
});
