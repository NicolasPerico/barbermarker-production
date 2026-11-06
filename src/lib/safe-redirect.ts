/** Aceita só caminhos internos; bloqueia "//site.com", "/\\site.com" e URLs absolutas (open redirect). */
export function safeNext(value: unknown, fallback = "/painel"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}
