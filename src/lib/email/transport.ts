export type OutgoingEmail = { to: string; subject: string; text: string; html: string };

/** Erro que não melhora tentando de novo (destinatário recusado, chave inválida). */
export class PermanentEmailError extends Error {}

export interface EmailTransport {
  name: string;
  send(msg: OutgoingEmail): Promise<{ id?: string }>;
}

/** Desenvolvimento: o e-mail aparece no terminal do `npm run dev` com o link clicável. */
const consoleTransport: EmailTransport = {
  name: "console",
  async send(msg) {
    console.info(
      `\n──── e-mail (não enviado de verdade) ────\nPara: ${msg.to}\nAssunto: ${msg.subject}\n\n${msg.text}\n─────────────────────────────────────────\n`,
    );
    return {};
  },
};

/** Produção: API HTTP do Resend (https://resend.com). Sem dependência extra, só fetch. */
function resendTransport(apiKey: string, from: string): EmailTransport {
  return {
    name: "resend",
    async send(msg) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        const msgErr = `Resend respondeu ${res.status}: ${detail}`;
        // 429 e 5xx são temporários; os demais 4xx (endereço inválido, domínio não verificado…) são permanentes.
        if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new PermanentEmailError(msgErr);
        throw new Error(msgErr);
      }
      const body = (await res.json().catch(() => ({}))) as { id?: string };
      return { id: body.id };
    },
  };
}

/**
 * EMAIL_TRANSPORT=console (padrão fora de produção) ou resend (RESEND_API_KEY + EMAIL_FROM).
 * Em produção sem configuração, o envio falha com mensagem clara em vez de "sumir" com os e-mails.
 */
export function getEmailTransport(): EmailTransport {
  const kind = process.env.EMAIL_TRANSPORT ?? (process.env.NODE_ENV === "production" ? "" : "console");
  if (kind === "console") return consoleTransport;
  if (kind === "resend") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!key || !from) throw new PermanentEmailError("Defina RESEND_API_KEY e EMAIL_FROM para enviar e-mails.");
    return resendTransport(key, from);
  }
  throw new PermanentEmailError("Defina EMAIL_TRANSPORT (console ou resend).");
}
