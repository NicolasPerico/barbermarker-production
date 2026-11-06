import bcrypt from "bcryptjs";

const COST = 12;

export const PASSWORD_RULES = [
  { id: "len", label: "Pelo menos 10 caracteres", test: (v: string) => v.length >= 10 },
  { id: "lower", label: "Uma letra minúscula", test: (v: string) => /[a-z]/.test(v) },
  { id: "upper", label: "Uma letra maiúscula", test: (v: string) => /[A-Z]/.test(v) },
  { id: "digit", label: "Um número", test: (v: string) => /\d/.test(v) },
] as const;

export function passwordErrors(value: string): string[] {
  return PASSWORD_RULES.filter((r) => !r.test(value)).map((r) => r.label);
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

// Hash descartável para gastar o mesmo tempo quando o e-mail não existe (evita enumeração por tempo de resposta).
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", COST);

export async function verifyPassword(plain: string, hash: string | null): Promise<boolean> {
  return bcrypt.compare(plain, hash ?? DUMMY_HASH).then((ok) => ok && hash !== null);
}
