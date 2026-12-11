
import nodemailer from "nodemailer";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

/** Erro que não melhora tentando de novo. */
export class PermanentEmailError extends Error {}

export interface EmailTransport {
  name: string;
  send(msg: OutgoingEmail): Promise<{ id?: string }>;
}

/** Desenvolvimento local: exibe o e-mail no terminal. */
const consoleTransport: EmailTransport = {
  name: "console",
  async send(msg) {
    console.info(
      `\n──── e-mail (não enviado de verdade) ────\nPara: ${msg.to}\nAssunto: ${msg.subject}\n\n${msg.text}\n─────────────────────────────────────────\n`,
    );
    return {};
  },
};

/** Envio via API do Resend. */
function resendTransport(apiKey: string, from: string): EmailTransport {
  return {
    name: "resend",
    async send(msg) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          text: msg.text,
          html: msg.html,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        const error = `Resend respondeu ${res.status}: ${detail}`;

        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          throw new PermanentEmailError(error);
        }

        throw new Error(error);
      }

      const body = (await res.json().catch(() => ({}))) as { id?: string };
      return { id: body.id };
    },
  };
}

/** Envio via Gmail SMTP usando senha de aplicativo. */
function smtpTransport(
  user: string,
  pass: string,
  from: string,
): EmailTransport {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || "587");
  const secure = process.env.SMTP_SECURE === "true";

  if (!Number.isInteger(port) || port <= 0) {
    throw new PermanentEmailError("SMTP_PORT inválida.");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: {
      user,
      pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    tls: {
      minVersion: "TLSv1.2",
    },
  });

  return {
    name: "smtp",
    async send(msg) {
      try {
        const result = await transporter.sendMail({
          from,
          to: msg.to,
          subject: msg.subject,
          text: msg.text,
          html: msg.html,
        });

        return { id: result.messageId };
      } catch (error) {
        const smtpError = error as {
          code?: string;
          responseCode?: number;
          message?: string;
        };

        const detail = (smtpError.message || "Falha no envio SMTP").slice(0, 300);

        if (
          smtpError.code === "EAUTH" ||
          (typeof smtpError.responseCode === "number" &&
            smtpError.responseCode >= 500 &&
            smtpError.responseCode < 600)
        ) {
          throw new PermanentEmailError(`SMTP recusou o envio: ${detail}`);
        }

        throw error;
      }
    },
  };
}

/**
 * console: desenvolvimento.
 * resend: API Resend.
 * smtp: Gmail SMTP.
 */
export function getEmailTransport(): EmailTransport {
  const kind =
    process.env.EMAIL_TRANSPORT ??
    (process.env.NODE_ENV === "production" ? "" : "console");

  if (kind === "console") {
    return consoleTransport;
  }

  if (kind === "resend") {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;

    if (!key || !from) {
      throw new PermanentEmailError(
        "Defina RESEND_API_KEY e EMAIL_FROM.",
      );
    }

    return resendTransport(key, from);
  }

  if (kind === "smtp") {
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const from = process.env.EMAIL_FROM;

    if (!user || !pass || !from) {
      throw new PermanentEmailError(
        "Defina SMTP_USER, SMTP_PASS e EMAIL_FROM.",
      );
    }

    return smtpTransport(user, pass, from);
  }

  throw new PermanentEmailError(
    "Defina EMAIL_TRANSPORT como console, resend ou smtp.",
  );
}
