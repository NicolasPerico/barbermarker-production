import type { IconName } from "@/components/ui/Icon";

// Cores que o dono pode escolher para a página da barbearia. Todas com contraste bom sobre o fundo escuro.
export const ACCENTS = {
  brass: { label: "Dourado", hex: "#D9A441" },
  copper: { label: "Cobre", hex: "#E07A3F" },
  ruby: { label: "Rubi", hex: "#E5484D" },
  rose: { label: "Rosa", hex: "#F472B6" },
  violet: { label: "Violeta", hex: "#A78BFA" },
  ocean: { label: "Azul", hex: "#60A5FA" },
  ice: { label: "Turquesa", hex: "#5EC8D8" },
  emerald: { label: "Verde", hex: "#34D399" },
} as const;

export type AccentKey = keyof typeof ACCENTS;
export const accentHex = (k: string | null | undefined) => (ACCENTS[k as AccentKey] ?? ACCENTS.brass).hex;

export const AMENITIES: { code: string; label: string; icon: IconName }[] = [
  { code: "wifi", label: "Wi-Fi", icon: "wifi" },
  { code: "ar", label: "Ar-condicionado", icon: "snow" },
  { code: "estacionamento", label: "Estacionamento", icon: "car" },
  { code: "cafe", label: "Café", icon: "coffee" },
  { code: "cerveja", label: "Cerveja e drinks", icon: "beer" },
  { code: "tv", label: "TV / futebol", icon: "tv" },
  { code: "games", label: "Videogame", icon: "gamepad" },
  { code: "infantil", label: "Corte infantil", icon: "baby" },
  { code: "acessivel", label: "Acessível", icon: "accessible" },
  { code: "pix", label: "Aceita Pix", icon: "pix" },
  { code: "cartao", label: "Aceita cartão", icon: "card" },
];
export const AMENITY_CODES: ReadonlySet<string> = new Set(AMENITIES.map((a) => a.code));

/** Só o @usuário, sem URL nem arroba: o link é montado aqui. */
export function handleOf(v: string | null | undefined) {
  if (!v) return null;
  const h = v
    .trim()
    .replace(/^https?:\/\/(www\.)?(instagram\.com|facebook\.com|fb\.com|tiktok\.com)\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "");
  return /^[A-Za-z0-9._-]{1,60}$/.test(h) ? h : null;
}

export const socialUrl = {
  instagram: (h: string) => `https://instagram.com/${h}`,
  facebook: (h: string) => `https://facebook.com/${h}`,
  tiktok: (h: string) => `https://www.tiktok.com/@${h}`,
};

export function mapsUrl(parts: (string | null | undefined)[]) {
  const q = parts.filter(Boolean).join(", ");
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}

/** Quanto da página está preenchido, com as dicas do que falta (mostrado ao dono). */
export function completeness(s: {
  logoImageId: string | null;
  coverImageId: string | null;
  tagline: string | null;
  description: string | null;
  addressLine: string | null;
  phone: string | null;
  whatsapp: string | null;
  instagram: string | null;
  galleryIds: string[];
  amenities: string[];
  teamWithPhoto: number;
  team: number;
}) {
  const checks: [boolean, string][] = [
    [!!s.logoImageId, "Envie o logo"],
    [!!s.coverImageId, "Coloque uma foto de capa"],
    [!!s.tagline, "Escreva um slogan curto"],
    [!!s.description && s.description.length >= 40, "Conte a história da barbearia em \"Sobre\""],
    [!!s.addressLine, "Informe o endereço"],
    [!!(s.whatsapp || s.phone), "Adicione WhatsApp ou telefone"],
    [!!s.instagram, "Ligue o Instagram"],
    [s.galleryIds.length >= 3, "Mostre pelo menos 3 fotos de cortes na galeria"],
    [s.amenities.length > 0, "Marque as comodidades"],
    [s.team > 0 && s.teamWithPhoto === s.team, "Coloque foto de cada profissional"],
  ];
  const done = checks.filter(([ok]) => ok).length;
  return { percent: Math.round((done / checks.length) * 100), tips: checks.filter(([ok]) => !ok).map(([, t]) => t) };
}
