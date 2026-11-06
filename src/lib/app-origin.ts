import { headers } from "next/headers";

/**
 * Endereço público da aplicação, para montar links (convite, senha, lembretes).
 * Usa APP_URL quando definido. Em produção ele é obrigatório: montar link de redefinição de senha a partir do
 * cabeçalho Host permitiria a um atacante mandar para a vítima um link apontando para o domínio dele.
 * Fora de uma requisição (tarefas agendadas) também só APP_URL serve.
 */
export async function appOrigin(): Promise<string> {
  const env = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (env) return env;
  if (process.env.NODE_ENV === "production") throw new Error("Defina APP_URL (ex.: https://app.barbermarker.com.br).");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  } catch {
    return "http://localhost:3000";
  }
}
