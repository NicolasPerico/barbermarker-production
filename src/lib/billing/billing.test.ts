import { describe, expect, it } from "vitest";
import { accessOf, addMonths, extendPeriod, GRACE_DAYS, withinLimit } from "./access";
import { planAllows } from "./features";
import { memoryRateLimit } from "../auth/rate-limit";

const now = new Date("2026-11-04T12:00:00Z");
const d = (days: number) => new Date(+now + days * 86_400_000);

describe("situação da assinatura", () => {
  it("teste vigente libera tudo", () => {
    const a = accessOf({ status: "TRIALING", trialEndsAt: d(3), currentPeriodEnd: null }, now);
    expect(a).toMatchObject({ state: "trial", writable: true, daysLeft: 3 });
  });
  it("teste vencido sem pagamento: só consulta, sem carência", () => {
    expect(accessOf({ status: "TRIALING", trialEndsAt: d(-1), currentPeriodEnd: null }, now).state).toBe("readonly");
  });
  it("pago e vigente", () => {
    expect(accessOf({ status: "ACTIVE", trialEndsAt: d(-40), currentPeriodEnd: d(10) }, now).state).toBe("active");
  });
  it("vencido há pouco: carência", () => {
    const a = accessOf({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: d(-2) }, now);
    expect(a.state).toBe("grace");
    expect(a.writable).toBe(true);
    expect(a.daysLeft).toBe(GRACE_DAYS - 2);
  });
  it("vencido além da carência: só consulta", () => {
    expect(accessOf({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: d(-(GRACE_DAYS + 1)) }, now).writable).toBe(false);
  });
  it("cancelada ou sem assinatura: só consulta", () => {
    expect(accessOf({ status: "CANCELED", trialEndsAt: d(5), currentPeriodEnd: d(30) }, now).state).toBe("readonly");
    expect(accessOf(null, now).state).toBe("readonly");
  });
});

describe("período pago", () => {
  it("pagar durante o teste começa no fim do teste", () => {
    const r = extendPeriod({ status: "TRIALING", trialEndsAt: d(5), currentPeriodEnd: null }, 1, now);
    expect(r.start).toEqual(d(5));
  });
  it("renovar antes do vencimento soma ao fim atual", () => {
    const r = extendPeriod({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: d(10) }, 2, now);
    expect(r.start).toEqual(d(10));
    expect(r.end).toEqual(addMonths(d(10), 2));
  });
  it("pagar atrasado começa hoje (não cobra o tempo parado)", () => {
    expect(extendPeriod({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: d(-20) }, 1, now).start).toEqual(now);
  });
  it("soma de meses respeita o fim do mês", () => {
    expect(addMonths(new Date("2026-01-31T10:00:00Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(addMonths(new Date("2027-12-15T00:00:00Z"), 3).toISOString()).toBe("2028-03-15T00:00:00.000Z");
  });
});

describe("limites e recursos", () => {
  it("limite nulo é ilimitado", () => {
    expect(withinLimit(null, 10_000)).toBe(true);
    expect(withinLimit(2, 1)).toBe(true);
    expect(withinLimit(2, 2)).toBe(false);
    expect(withinLimit(2, 2, 0)).toBe(true);
  });
  it("permissões dependentes de recurso", () => {
    expect(planAllows(["stock"], "finance.view")).toBe(false);
    expect(planAllows(["stock"], "products.manage")).toBe(true);
    expect(planAllows([], "agenda.view")).toBe(true);
  });
});

describe("limitador em memória", () => {
  it("bloqueia depois do máximo e reabre na janela seguinte", () => {
    const k = `t:${Math.random()}`;
    const t0 = 1_000_000;
    expect(memoryRateLimit(k, 2, 1000, t0).ok).toBe(true);
    expect(memoryRateLimit(k, 2, 1000, t0 + 1).ok).toBe(true);
    const blocked = memoryRateLimit(k, 2, 1000, t0 + 2);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(1);
    expect(memoryRateLimit(k, 2, 1000, t0 + 1001).ok).toBe(true);
  });
});
