import { renderEmail, type EmailContent } from "./render";

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export function verifyEmailTemplate(i: { name: string; url: string; hours: number }): EmailContent {
  return renderEmail({
    subject: "Confirme seu e-mail no BarberMarker",
    heading: `Olá, ${firstName(i.name)}`,
    paragraphs: [
      "Falta só confirmar que este e-mail é seu. Assim você recebe confirmações, lembretes e consegue recuperar a senha.",
      `O link vale ${i.hours} horas e só funciona uma vez.`,
      "Se você não criou uma conta no BarberMarker, ignore este e-mail.",
    ],
    cta: { label: "Confirmar e-mail", url: i.url },
  });
}

export function passwordResetTemplate(i: { name: string; url: string; minutes: number }): EmailContent {
  return renderEmail({
    subject: "Redefinição de senha do BarberMarker",
    heading: `Olá, ${firstName(i.name)}`,
    paragraphs: [
      "Recebemos um pedido para redefinir a senha da sua conta.",
      `O link vale ${i.minutes} minutos e só funciona uma vez. Ao trocar a senha, todas as sessões abertas são encerradas.`,
      "Se não foi você, ignore este e-mail: sua senha continua a mesma.",
    ],
    cta: { label: "Criar nova senha", url: i.url },
  });
}

export function passwordChangedTemplate(i: { name: string; url: string }): EmailContent {
  return renderEmail({
    subject: "Sua senha do BarberMarker foi alterada",
    heading: `Olá, ${firstName(i.name)}`,
    paragraphs: [
      "A senha da sua conta acabou de ser alterada e todas as sessões abertas foram encerradas.",
      "Se não foi você, peça uma nova redefinição de senha agora e fale com a barbearia ou com o suporte.",
    ],
    cta: { label: "Entrar", url: i.url },
  });
}

export function invitationTemplate(i: { shopName: string; role: "OWNER" | "PROFESSIONAL"; url: string; days: number }): EmailContent {
  const role = i.role === "OWNER" ? "proprietário" : "profissional";
  return renderEmail({
    subject: `Convite para ${i.shopName} no BarberMarker`,
    heading: `Você foi convidado para ${i.shopName}`,
    paragraphs: [
      `A barbearia ${i.shopName} convidou você para entrar no BarberMarker como ${role}.`,
      `Use este mesmo e-mail para criar a conta ou entrar. O convite vale ${i.days} dias.`,
      "Se você não esperava este convite, ignore este e-mail.",
    ],
    cta: { label: "Ver convite", url: i.url },
  });
}

/** E-mail genérico de aviso (agendamento confirmado, cancelado, lembrete). Mesmo título e texto da notificação interna. */
export function noticeTemplate(i: { name: string; title: string; body: string; cta?: { label: string; url: string }; prefsUrl: string }): EmailContent {
  return renderEmail({
    subject: i.title,
    heading: i.title,
    paragraphs: [`Olá, ${firstName(i.name)}.`, i.body],
    cta: i.cta,
    footer: `Você recebe este aviso porque tem uma conta no BarberMarker. Para parar de receber e-mails de agendamento, acesse ${i.prefsUrl}`,
  });
}
