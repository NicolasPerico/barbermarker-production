import { describe, expect, it } from "vitest";
import { accessOf, GRACE_DAYS } from "./access";
import { brDate, firstDueDate, formatDocument, invoiceStateOf, normalizeDocument, reaisToCents } from "./gateway";

const now = new Date("2026-11-06T15:00:00Z");
const d = (days: number) => new Date(+now + days * 86_400_000);

describe("CPF e CNPJ", () => {
  it("aceita documentos válidos com ou sem pontuação", () => {
    expect(normalizeDocument("529.982.247-25")).toBe("52998224725");
    expect(normalizeDocument("11.222.333/0001-81")).toBe("11222333000181");
  });
  it("recusa dígito verificador errado, repetidos e tamanhos estranhos", () => {
    expect(normalizeDocument("529.982.247-24")).toBeNull();
    expect(normalizeDocument("111.111.111-11")).toBeNull();
    expect(normalizeDocument("11.222.333/0001-82")).toBeNull();
    expect(normalizeDocument("123")).toBeNull();
  });
  it("formata para exibir", () => {
    expect(formatDocument("52998224725")).toBe("529.982.247-25");
    expect(formatDocument("11222333000181")).toBe("11.222.333/0001-81");
  });
});

describe("situação do pagamento no gateway", () => {
  it("pago, aberto e anulado", () => {
    expect(invoiceStateOf("RECEIVED")).toBe("PAID");
    expect(invoiceStateOf("CONFIRMED")).toBe("PAID");
    expect(invoiceStateOf("PENDING")).toBe("OPEN");
    expect(invoiceStateOf("OVERDUE")).toBe("OPEN");
    expect(invoiceStateOf("REFUNDED")).toBe("VOID");
    expect(invoiceStateOf("CHARGEBACK_REQUESTED")).toBe("VOID");
    expect(invoiceStateOf("RECEIVED", true)).toBe("VOID");
  });
  it("status desconhecido nunca libera acesso", () => {
    expect(invoiceStateOf("ALGUM_STATUS_NOVO")).toBe("OPEN");
  });
  it("valor em reais vira centavos sem erro de arredondamento", () => {
    expect(reaisToCents(119.9)).toBe(11990);
    expect(reaisToCents(59.9)).toBe(5990);
  });
});

describe("primeiro vencimento ao assinar", () => {
  it("em teste: vence no fim do teste", () => {
    expect(firstDueDate({ status: "TRIALING", trialEndsAt: d(10), currentPeriodEnd: null }, now)).toBe(brDate(d(10)));
  });
  it("já pago adiante: vence no fim do pago", () => {
    expect(firstDueDate({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: d(20) }, now)).toBe(brDate(d(20)));
  });
  it("vencido ou só consulta: vence hoje", () => {
    expect(firstDueDate({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: d(-30) }, now)).toBe("2026-11-06");
    expect(firstDueDate({ status: "CANCELED", trialEndsAt: d(-3), currentPeriodEnd: null }, now)).toBe("2026-11-06");
  });
  it("usa a data de Brasília, não a de UTC", () => {
    expect(brDate(new Date("2026-11-07T01:30:00Z"))).toBe("2026-11-06");
  });
});

describe("cancelada pelo dono", () => {
  it("vale até o fim do pago e não ganha carência", () => {
    const sub = { status: "ACTIVE" as const, trialEndsAt: null, currentPeriodEnd: d(5), cancelAtPeriodEnd: true };
    expect(accessOf(sub, now).state).toBe("active");
    expect(accessOf({ ...sub, currentPeriodEnd: d(-1) }, now).state).toBe("readonly");
    expect(accessOf({ ...sub, currentPeriodEnd: d(-1), cancelAtPeriodEnd: false }, now).state).toBe("grace");
    expect(GRACE_DAYS).toBeGreaterThan(1);
  });
});
