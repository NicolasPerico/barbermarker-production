/** Textos dos resultados de aceite de convite (link do e-mail e painel). */
export const INVITE_MESSAGES = {
  unverified:
    "Confirme seu e-mail (link enviado no cadastro) para aceitar o convite pelo painel, ou use o link que chegou no e-mail do convite.",
  invalid: "Este convite não existe. Peça um novo ao proprietário.",
  used: "Este convite já foi usado ou cancelado.",
  expired: "Este convite expirou. Peça um novo ao proprietário.",
  wrong_email: "Este convite foi enviado para outro e-mail. Entre com a conta do e-mail convidado.",
  shop_unavailable: "Esta barbearia está indisponível no momento.",
  limit: "A barbearia chegou ao limite de profissionais do plano. Peça ao proprietário para trocar de plano.",
} as const;

export type InviteMessageCode = keyof typeof INVITE_MESSAGES;

export function inviteMessage(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(INVITE_MESSAGES, code) ? INVITE_MESSAGES[code as InviteMessageCode] : null;
}
