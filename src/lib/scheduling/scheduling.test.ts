import { describe, expect, it } from "vitest";
import { addDays, isValidDate, localTimeOf, weekdayOf, zonedToUtc } from "./time";
import { computeSlots, intersectWindows, windowsAreValid } from "./slots";
import { canClientCancel, canTransition } from "./status";
import { parseMoneyToCents } from "../money";

const SP = "America/Sao_Paulo";
const at = (date: string, hm: string) => zonedToUtc(date, hm, SP);
const hms = (ds: Date[]) => ds.map((d) => localTimeOf(d, SP));

describe("fuso horário", () => {
  it("converte hora de São Paulo para UTC", () => {
    expect(at("2026-11-04", "09:00").toISOString()).toBe("2026-11-04T12:00:00.000Z");
  });
  it("respeita horário de verão em outro fuso", () => {
    expect(zonedToUtc("2026-01-15", "09:00", "America/New_York").toISOString()).toBe("2026-01-15T14:00:00.000Z");
    expect(zonedToUtc("2026-07-15", "09:00", "America/New_York").toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });
  it("valida datas e calcula dia da semana", () => {
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-11-04")).toBe(true);
    expect(weekdayOf("2026-11-04")).toBe(3);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("janelas", () => {
  it("cruza expediente com horário da barbearia", () => {
    expect(intersectWindows([{ start: "08:00", end: "12:00" }, { start: "13:00", end: "20:00" }], [{ start: "09:00", end: "19:00" }]))
      .toEqual([{ start: "09:00", end: "12:00" }, { start: "13:00", end: "19:00" }]);
  });
  it("recusa faixas sobrepostas ou invertidas", () => {
    expect(windowsAreValid([{ start: "09:00", end: "12:00" }, { start: "11:00", end: "14:00" }])).toBe(false);
    expect(windowsAreValid([{ start: "12:00", end: "09:00" }])).toBe(false);
    expect(windowsAreValid([{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }])).toBe(true);
  });
});

describe("cálculo de horários livres", () => {
  const base = {
    date: "2026-11-05",
    timezone: SP,
    windows: [{ start: "09:00", end: "12:00" }],
    busy: [],
    durationMin: 60,
    stepMin: 30,
    now: at("2026-11-04", "08:00"),
    minLeadMin: 0,
  };

  it("cabe o atendimento inteiro dentro da janela", () => {
    expect(hms(computeSlots(base))).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("não sobrepõe agendamento existente, mas pode encostar nele", () => {
    const busy = [{ start: at("2026-11-05", "10:00"), end: at("2026-11-05", "11:00") }];
    expect(hms(computeSlots({ ...base, busy }))).toEqual(["09:00", "11:00"]);
  });

  it("intervalo de almoço fica de fora", () => {
    const windows = [{ start: "11:00", end: "12:00" }, { start: "13:00", end: "14:00" }];
    expect(hms(computeSlots({ ...base, windows }))).toEqual(["11:00", "13:00"]);
  });

  it("não oferece horário no passado nem sem a antecedência mínima", () => {
    const now = at("2026-11-05", "09:10");
    expect(hms(computeSlots({ ...base, now, minLeadMin: 30 }))).toEqual(["10:00", "10:30", "11:00"]);
  });
});

describe("status", () => {
  const now = at("2026-11-05", "10:00");
  it("bloqueia transições inválidas", () => {
    expect(canTransition("COMPLETED", "CANCELED", now, now)).toBe(false);
    expect(canTransition("CONFIRMED", "COMPLETED", now, now)).toBe(true);
  });
  it("falta só depois do início", () => {
    expect(canTransition("CONFIRMED", "NO_SHOW", at("2026-11-05", "11:00"), now)).toBe(false);
    expect(canTransition("CONFIRMED", "NO_SHOW", at("2026-11-05", "09:00"), now)).toBe(true);
  });
  it("cliente cancela respeitando antecedência", () => {
    const appt = { status: "CONFIRMED" as const, startsAt: at("2026-11-05", "11:00") };
    expect(canClientCancel(appt, 120, now)).toBe(false);
    expect(canClientCancel(appt, 60, now)).toBe(true);
  });
});

describe("dinheiro", () => {
  it("entende formatos brasileiros", () => {
    expect(parseMoneyToCents("35")).toBe(3500);
    expect(parseMoneyToCents("35,5")).toBe(3550);
    expect(parseMoneyToCents("R$ 1.234,56")).toBe(123456);
    expect(parseMoneyToCents("35.50")).toBe(3550);
    expect(parseMoneyToCents("-10")).toBeNull();
    expect(parseMoneyToCents("abc")).toBeNull();
  });
});
