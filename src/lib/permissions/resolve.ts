// Regra de precedência da especificação (seção 7.3), em função pura para ser testável:
//  1. Administrador da plataforma: acesso total.
//  2. Dono: privilégios fixos, nada os remove.
//  3. Permissão individual explícita (allow ou deny) vence os grupos.
//  4. Sem individual, vale a união das permissões dos grupos.
//  5. Sem autorização: negado.

export type ResolveInput = {
  isPlatformAdmin: boolean;
  role: "OWNER" | "PROFESSIONAL";
  membershipActive: boolean;
  shopActive: boolean;
  groupCodes: ReadonlySet<string>;
  overrides: ReadonlyMap<string, boolean>; // code -> allow
};

export function can(input: ResolveInput, code: string): boolean {
  if (input.isPlatformAdmin) return true;
  if (!input.shopActive || !input.membershipActive) return false;
  if (input.role === "OWNER") return true;
  const override = input.overrides.get(code);
  if (override !== undefined) return override;
  return input.groupCodes.has(code);
}
