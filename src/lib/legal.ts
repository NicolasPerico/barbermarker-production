// Documentos legais e identificação do controlador (LGPD, art. 9º e 41).
// Mudou o texto de um documento? Atualize a versão: quem já aceitou a anterior verá o aviso para aceitar de novo.

export const LEGAL_DOCS = {
  terms: { title: "Termos de Uso", path: "/termos", version: "2026-11-05" },
  privacy: { title: "Política de Privacidade", path: "/privacidade", version: "2026-11-05" },
} as const;

export type LegalDoc = keyof typeof LEGAL_DOCS;
export const REQUIRED_DOCS: LegalDoc[] = ["terms", "privacy"];

/** Quais documentos ainda precisam de aceite, dada a última versão aceita de cada um. */
export function pendingDocs(accepted: { document: string; version: string }[]): LegalDoc[] {
  return REQUIRED_DOCS.filter((d) => !accepted.some((a) => a.document === d && a.version === LEGAL_DOCS[d].version));
}

/** Dados do controlador vêm do ambiente (cada instalação tem os seus). Faltando, a página mostra um aviso visível. */
export function legalEntity() {
  const env = (k: string) => process.env[k]?.trim() || null;
  return {
    company: env("LEGAL_COMPANY_NAME") ?? "NPEX Digital Solutions",
    cnpj: env("LEGAL_CNPJ"),
    address: env("LEGAL_ADDRESS"),
    city: env("LEGAL_FORUM_CITY") ?? "da sede do controlador",
    dpoName: env("DPO_NAME"),
    dpoEmail: env("DPO_EMAIL"),
    supportEmail: env("SUPPORT_EMAIL") ?? env("DPO_EMAIL"),
  };
}

export const fmtVersion = (v: string) => new Date(`${v}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });

/** Prazos de guarda aplicados pela limpeza automática (mostrados na Política de Privacidade). */
export const RETENTION = {
  sessionsDays: 183, // registros de acesso: 6 meses (Marco Civil da Internet, art. 15)
  tokensDays: 30,
  emailsDays: 180,
  notificationsReadDays: 365,
  notificationsAnyDays: 730,
  paymentEventsDays: 730,
  unverifiedAccountDays: 180,
} as const;
