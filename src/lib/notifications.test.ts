import { describe, expect, it } from "vitest";
import { escapeHtml, renderEmail } from "./email/render";
import { invitationTemplate, noticeTemplate } from "./email/templates";
import { MAX_EMAIL_ATTEMPTS, onFailure, retryDelayMs } from "./email/retry";
import { needsReminder } from "./scheduling/reminders";
import { buildIcs, googleCalendarUrl, whatsappLink, whatsappNumber } from "./integrations";

describe("e-mail", () => {
  it("escapa HTML vindo do usuário", () => {
    expect(escapeHtml(`<script>"x"&'y'</script>`)).toBe("&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;");
    const e = noticeTemplate({ name: "<b>Ana</b>", title: "Aviso", body: "<img src=x onerror=alert(1)>", prefsUrl: "http://x/n" });
    expect(e.html).not.toContain("<img");
    expect(e.html).not.toContain("<b>Ana");
    expect(e.text).toContain("<img src=x"); // o texto puro não é HTML
  });

  it("recusa links que não são http(s)", () => {
    expect(() => renderEmail({ subject: "s", heading: "h", paragraphs: [], cta: { label: "x", url: "javascript:alert(1)" } })).toThrow();
  });

  it("assunto em uma linha só", () => {
    const e = renderEmail({ subject: "Oi\r\nBcc: a@b.c", heading: "h", paragraphs: [] });
    expect(e.subject).toBe("Oi Bcc: a@b.c");
  });

  it("convite traz link, barbearia e papel", () => {
    const e = invitationTemplate({ shopName: "Navalha & Cia", role: "OWNER", url: "https://app.test/convite/abc", days: 7 });
    expect(e.subject).toContain("Navalha & Cia");
    expect(e.html).toContain("Navalha &amp; Cia");
    expect(e.text).toContain("https://app.test/convite/abc");
    expect(e.text).toContain("proprietário");
  });
});

describe("novas tentativas de envio", () => {
  const now = new Date("2026-11-04T12:00:00Z");
  it("espera cada vez mais", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(300_000);
    expect(retryDelayMs(99)).toBe(2 * 3_600_000);
  });
  it("desiste depois do máximo ou em erro permanente", () => {
    expect(onFailure(MAX_EMAIL_ATTEMPTS, false, now)).toEqual({ status: "FAILED" });
    expect(onFailure(1, true, now)).toEqual({ status: "FAILED" });
    expect(onFailure(1, false, now)).toEqual({ status: "PENDING", nextAttemptAt: new Date(+now + 60_000) });
  });
});

describe("lembretes", () => {
  const now = new Date("2026-11-04T12:00:00Z");
  const h = (n: number) => new Date(+now + n * 3_600_000);
  const base = { status: "CONFIRMED", startsAt: h(20), createdAt: h(-48), reminderSentAt: null };

  it("lembra quem tem horário nas próximas 24 h", () => expect(needsReminder(base, now)).toBe(true));
  it("não lembra duas vezes", () => expect(needsReminder({ ...base, reminderSentAt: now }, now)).toBe(false));
  it("não lembra horário cancelado", () => expect(needsReminder({ ...base, status: "CANCELED" }, now)).toBe(false));
  it("fora da janela", () => {
    expect(needsReminder({ ...base, startsAt: h(30) }, now)).toBe(false);
    expect(needsReminder({ ...base, startsAt: h(0.5) }, now)).toBe(false);
  });
  it("não lembra quem marcou há pouco para daqui a pouco", () =>
    expect(needsReminder({ ...base, startsAt: h(2), createdAt: h(-0.5) }, now)).toBe(false));
});

describe("integrações", () => {
  it("normaliza telefone para o WhatsApp", () => {
    expect(whatsappNumber("41999998888")).toBe("5541999998888");
    expect(whatsappNumber("4133334444")).toBe("554133334444");
    expect(whatsappNumber("5541999998888")).toBe("5541999998888");
    expect(whatsappNumber("123")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
    expect(whatsappLink("41999998888", "Olá & tchau")).toBe("https://wa.me/5541999998888?text=Ol%C3%A1%20%26%20tchau");
  });

  const ev = {
    uid: "abc",
    title: "Corte; barba, e mais",
    description: "linha 1\nlinha 2 com uma descrição bem comprida para passar de setenta e cinco caracteres no arquivo",
    location: "Rua A, 10",
    startsAt: new Date("2026-11-05T13:00:00Z"),
    endsAt: new Date("2026-11-05T13:30:00Z"),
    now: new Date("2026-11-04T12:00:00Z"),
  };

  it("gera .ics válido, escapado e com linhas dobradas", () => {
    const ics = buildIcs(ev);
    expect(ics).toContain("DTSTART:20261105T130000Z");
    expect(ics).toContain("DTEND:20261105T133000Z");
    expect(ics).toContain("SUMMARY:Corte\\; barba\\, e mais");
    expect(ics.endsWith("\r\n")).toBe(true);
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });

  it("monta link do Google Agenda", () => {
    const u = new URL(googleCalendarUrl(ev));
    expect(u.searchParams.get("dates")).toBe("20261105T130000Z/20261105T133000Z");
    expect(u.searchParams.get("text")).toBe(ev.title);
  });
});
