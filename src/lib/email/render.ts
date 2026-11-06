export type EmailContent = { subject: string; text: string; html: string };

const HTML_ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Tudo que vem do usuário (nome, serviço, barbearia) passa por aqui antes de entrar no HTML. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/** Só aceita links http(s) absolutos: nada de javascript:, data: ou caminhos relativos no e-mail. */
export function safeUrl(url: string): string {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("URL de e-mail inválida");
  return u.toString();
}

/** Remove quebras de linha do assunto (evita injeção de cabeçalho em transportes SMTP). */
function oneLine(s: string): string {
  return s.replace(/[\r\n]+/g, " ").trim().slice(0, 200);
}

/**
 * Monta um e-mail simples e legível em qualquer cliente: título, parágrafos, um botão opcional e rodapé.
 * A versão em texto puro sai junto (alguns clientes e filtros de spam dependem dela).
 */
export function renderEmail(i: {
  subject: string;
  heading: string;
  paragraphs: string[];
  cta?: { label: string; url: string };
  footer?: string;
}): EmailContent {
  const cta = i.cta && { label: i.cta.label, url: safeUrl(i.cta.url) };
  const footer = i.footer ?? "BarberMarker · NPEX Digital Solutions";

  const text = [
    i.heading,
    "",
    ...i.paragraphs.flatMap((p) => [p, ""]),
    ...(cta ? [`${cta.label}: ${cta.url}`, ""] : []),
    "—",
    footer,
  ].join("\n");

  const p = (s: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#2b2b2b">${escapeHtml(s)}</p>`;
  const button = cta
    ? `<p style="margin:24px 0"><a href="${escapeHtml(cta.url)}" style="display:inline-block;background:#D9A441;color:#111111;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:6px">${escapeHtml(cta.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#666666">Se o botão não funcionar, copie e cole no navegador:<br><span style="word-break:break-all">${escapeHtml(cta.url)}</span></p>`
    : "";

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(oneLine(i.subject))}</title></head>
<body style="margin:0;padding:0;background:#f4f1ea">
<div style="max-width:560px;margin:0 auto;padding:32px 20px;font-family:Arial,Helvetica,sans-serif">
<p style="margin:0 0 24px;font-size:20px;font-weight:bold;color:#111111">Barber<span style="color:#B8862B">Marker</span></p>
<div style="background:#ffffff;border-radius:8px;padding:28px 24px">
<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;color:#111111">${escapeHtml(i.heading)}</h1>
${i.paragraphs.map(p).join("\n")}
${button}
</div>
<p style="margin:20px 0 0;font-size:12px;color:#777777">${escapeHtml(footer)}</p>
</div>
</body></html>`;

  return { subject: oneLine(i.subject), text, html };
}
