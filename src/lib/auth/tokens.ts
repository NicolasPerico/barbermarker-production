import { createHash, randomBytes } from "node:crypto";

/** Token aleatório de 256 bits. O valor bruto vai ao usuário; só o hash vai ao banco. */
export function generateToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
