// Imagens da barbearia: validação pelo conteúdo (não pela extensão ou pelo tipo que o navegador diz).

export const MAX_IMAGE_BYTES = 1_500_000;
export const MAX_GALLERY = 12;

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

/** Reconhece JPEG, PNG e WebP pelos primeiros bytes. SVG e outros formatos são recusados. */
export function sniffImage(b: Uint8Array): ImageMime | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return "image/png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Endereço público da imagem. O id muda a cada envio, então o cache pode ser eterno. */
export const mediaUrl = (id: string | null | undefined) => (id ? `/api/midia/${id}` : null);
