import { describe, expect, it } from "vitest";
import { LEGAL_DOCS, RETENTION, pendingDocs } from "./legal";

describe("aceite dos documentos", () => {
  const current = Object.entries(LEGAL_DOCS).map(([document, d]) => ({ document, version: d.version }));

  it("conta nova sem aceite precisa aceitar os dois", () => {
    expect(pendingDocs([])).toEqual(["terms", "privacy"]);
  });
  it("com as versões atuais aceitas, nada pendente", () => {
    expect(pendingDocs(current)).toEqual([]);
  });
  it("versão antiga de um documento pede novo aceite só dele", () => {
    const old = current.map((c) => (c.document === "privacy" ? { ...c, version: "2020-01-01" } : c));
    expect(pendingDocs(old)).toEqual(["privacy"]);
  });
  it("aceites antigos junto com o atual não atrapalham", () => {
    expect(pendingDocs([...current, { document: "terms", version: "2020-01-01" }])).toEqual([]);
  });
});

describe("prazos de guarda", () => {
  it("registros de acesso ficam pelo menos 6 meses (Marco Civil, art. 15)", () => {
    expect(RETENTION.sessionsDays).toBeGreaterThanOrEqual(182);
  });
  it("versões são datas válidas", () => {
    for (const d of Object.values(LEGAL_DOCS)) expect(Number.isNaN(Date.parse(d.version))).toBe(false);
  });
});
