import type { PermissionCode } from "@/lib/permissions/catalog";

// Recursos que dependem do plano. O que não está aqui (agenda, serviços, vendas, equipe) vem em todos.
export const FEATURES = [
  { code: "stock", label: "Produtos e estoque" },
  { code: "finance", label: "Financeiro" },
  { code: "reports", label: "Relatórios" },
] as const;

export type FeatureCode = (typeof FEATURES)[number]["code"];
export const FEATURE_CODES: ReadonlySet<string> = new Set(FEATURES.map((f) => f.code));

/** Permissão → recurso do plano. Sem o recurso, a permissão vale "não" mesmo para o dono. */
const PERMISSION_FEATURE: Partial<Record<PermissionCode, FeatureCode>> = {
  "products.manage": "stock",
  "stock.manage": "stock",
  "finance.view": "finance",
  "finance.manage": "finance",
  "reports.view": "reports",
};

export function featureFor(code: PermissionCode): FeatureCode | undefined {
  return PERMISSION_FEATURE[code];
}

export function planAllows(features: readonly string[], code: PermissionCode): boolean {
  const f = featureFor(code);
  return !f || features.includes(f);
}
