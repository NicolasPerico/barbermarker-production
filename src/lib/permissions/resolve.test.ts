import { describe, expect, it } from "vitest";
import { can, type ResolveInput } from "./resolve";

const base: ResolveInput = {
  isPlatformAdmin: false,
  role: "PROFESSIONAL",
  membershipActive: true,
  shopActive: true,
  groupCodes: new Set(["reports.view", "agenda.view"]),
  overrides: new Map(),
};

describe("can()", () => {
  it("nega por padrão quando nada autoriza", () => {
    expect(can(base, "finance.view")).toBe(false);
  });

  it("herda dos grupos", () => {
    expect(can(base, "reports.view")).toBe(true);
  });

  it("negativa individual vence o grupo", () => {
    const input = { ...base, overrides: new Map([["reports.view", false]]) };
    expect(can(input, "reports.view")).toBe(false);
  });

  it("concessão individual vence a ausência no grupo", () => {
    const input = { ...base, overrides: new Map([["finance.view", true]]) };
    expect(can(input, "finance.view")).toBe(true);
  });

  it("dono mantém tudo, mesmo com negativa individual", () => {
    const input = { ...base, role: "OWNER" as const, overrides: new Map([["finance.view", false]]) };
    expect(can(input, "finance.view")).toBe(true);
  });

  it("vínculo suspenso ou barbearia inativa bloqueia até o dono", () => {
    expect(can({ ...base, role: "OWNER", membershipActive: false }, "agenda.view")).toBe(false);
    expect(can({ ...base, role: "OWNER", shopActive: false }, "agenda.view")).toBe(false);
  });

  it("admin da plataforma acessa tudo", () => {
    expect(can({ ...base, isPlatformAdmin: true, shopActive: false }, "finance.view")).toBe(true);
  });
});
