import { describe, expect, it } from "vitest";
import { openState } from "./hours";
import { sniffImage } from "./media";
import { accentHex, completeness, handleOf, mapsUrl } from "./theme";

const hours = [
  { weekday: 1, opensAt: "09:00", closesAt: "19:00" },
  { weekday: 2, opensAt: "09:00", closesAt: "19:00" },
  { weekday: 6, opensAt: "08:00", closesAt: "14:00" },
];

describe("aberto agora", () => {
  it("dentro do horário: aberto até o fechamento", () => {
    expect(openState(hours, 1, "10:30")).toEqual({ open: true, closingSoon: false, until: "19:00" });
  });
  it("na última hora avisa que fecha em breve", () => {
    expect(openState(hours, 1, "18:15")).toMatchObject({ open: true, closingSoon: true });
  });
  it("antes de abrir: abre hoje", () => {
    expect(openState(hours, 2, "07:00")).toEqual({ open: false, next: { label: "hoje", at: "09:00" } });
  });
  it("depois de fechar: próximo dia com horário", () => {
    expect(openState(hours, 2, "19:00")).toEqual({ open: false, next: { label: "sáb", at: "08:00" } });
    expect(openState(hours, 1, "20:00")).toEqual({ open: false, next: { label: "amanhã", at: "09:00" } });
  });
  it("sábado à tarde pula o domingo fechado", () => {
    expect(openState(hours, 6, "15:00")).toEqual({ open: false, next: { label: "seg", at: "09:00" } });
  });
  it("sem horário cadastrado não mostra selo", () => {
    expect(openState([], 1, "10:00")).toBeNull();
  });
});

describe("imagens", () => {
  const pad = (b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  it("reconhece JPEG, PNG e WebP pelo conteúdo", () => {
    expect(sniffImage(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImage(pad([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });
  it("recusa SVG, HTML e arquivos curtos", () => {
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<html><body>oi</body></html>"))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});

describe("página da barbearia", () => {
  it("redes sociais: aceita @, link ou nome, recusa lixo", () => {
    expect(handleOf("@barbearia.top")).toBe("barbearia.top");
    expect(handleOf("https://www.instagram.com/barbearia_top/?hl=pt")).toBe("barbearia_top");
    expect(handleOf("https://tiktok.com/@corte")).toBe("corte");
    expect(handleOf("javascript:alert(1)")).toBeNull();
    expect(handleOf("")).toBeNull();
  });
  it("cor desconhecida volta para o dourado", () => {
    expect(accentHex("ruby")).toBe("#E5484D");
    expect(accentHex("<script>")).toBe("#D9A441");
  });
  it("link do mapa monta a busca com o endereço", () => {
    expect(mapsUrl(["Rua A, 1", null, "SP"])).toBe("https://www.google.com/maps/search/?api=1&query=Rua%20A%2C%201%2C%20SP");
    expect(mapsUrl([null, undefined])).toBeNull();
  });
  it("completude conta o que falta", () => {
    const empty = completeness({
      logoImageId: null, coverImageId: null, tagline: null, description: null, addressLine: null, phone: null,
      whatsapp: null, instagram: null, galleryIds: [], amenities: [], teamWithPhoto: 0, team: 1,
    });
    expect(empty.percent).toBe(0);
    expect(empty.tips).toHaveLength(10);
    const full = completeness({
      logoImageId: "a", coverImageId: "b", tagline: "x", description: "x".repeat(50), addressLine: "r", phone: null,
      whatsapp: "1", instagram: "i", galleryIds: ["1", "2", "3"], amenities: ["wifi"], teamWithPhoto: 2, team: 2,
    });
    expect(full).toEqual({ percent: 100, tips: [] });
  });
});
