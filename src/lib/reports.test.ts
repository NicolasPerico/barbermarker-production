import { describe, expect, it } from "vitest";
import { percentChange, resolvePeriod } from "./period";
import { centsCell, toCsv } from "./csv";
import { zonedToUtc } from "./scheduling/time";

const SP = "America/Sao_Paulo";
const now = zonedToUtc("2026-11-04", "10:00", SP);

describe("períodos", () => {
  it("este mês compara com o mesmo trecho do mês anterior", () => {
    const p = resolvePeriod({}, SP, now);
    expect([p.from, p.to, p.prevFrom, p.prevTo]).toEqual(["2026-11-01", "2026-11-04", "2026-10-01", "2026-10-04"]);
  });
  it("mês passado compara com o mês inteiro antes dele", () => {
    const p = resolvePeriod({ periodo: "mes-anterior" }, SP, now);
    expect([p.from, p.to, p.prevFrom, p.prevTo]).toEqual(["2026-10-01", "2026-10-31", "2026-09-01", "2026-09-30"]);
  });
  it("últimos 7 dias compara com os 7 anteriores", () => {
    const p = resolvePeriod({ periodo: "7d" }, SP, now);
    expect([p.from, p.to, p.prevFrom, p.prevTo, p.days]).toEqual(["2026-10-29", "2026-11-04", "2026-10-22", "2026-10-28", 7]);
  });
  it("mês curto não estoura no anterior (31 de março → fevereiro)", () => {
    const p = resolvePeriod({}, SP, zonedToUtc("2026-03-31", "10:00", SP));
    expect([p.prevFrom, p.prevTo]).toEqual(["2026-02-01", "2026-02-28"]);
  });
  it("personalizado inválido cai no mês atual; futuro é cortado em hoje", () => {
    expect(resolvePeriod({ periodo: "personalizado", de: "2026-11-10", ate: "2026-11-01" }, SP, now).preset).toBe("mes");
    expect(resolvePeriod({ periodo: "personalizado", de: "2026-10-01", ate: "2026-12-31" }, SP, now).to).toBe("2026-11-04");
  });
  it("calcula variação", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
});

describe("csv", () => {
  it("usa ponto e vírgula, BOM e escapa aspas", () => {
    expect(toCsv(["Nome", "Valor"], [['Corte "VIP"', centsCell(3550)]])).toBe('﻿Nome;Valor\r\n"Corte ""VIP""";35,50\r\n');
  });
  it("neutraliza fórmulas", () => {
    expect(toCsv(["x"], [["=1+1"]])).toBe("﻿x\r\n'=1+1\r\n");
  });
});
