"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireTenantWrite } from "@/lib/tenant/guard";
import type { ActionState } from "@/lib/form-state";
import { ACCENTS, AMENITY_CODES, handleOf } from "@/lib/shop/theme";
import { MAX_GALLERY, MAX_IMAGE_BYTES, sniffImage } from "@/lib/shop/media";

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .optional()
    .transform((v) => v || null);

const infoSchema = z.object({
  slug: z.string(),
  name: z.string().trim().min(2, "Informe o nome").max(120),
  tagline: opt(90),
  description: opt(1200),
  phone: opt(30),
  whatsapp: opt(30),
  email: opt(120).refine((v) => v === null || z.string().email().safeParse(v).success, "E-mail inválido"),
  instagram: opt(120),
  facebook: opt(120),
  tiktok: opt(120),
  addressLine: opt(160),
  city: opt(80),
  state: opt(2),
  postalCode: opt(12),
  accentColor: z.string().refine((v) => v in ACCENTS, "Cor inválida"),
  cancelHours: z.coerce.number().int().min(0, "Mínimo 0").max(72, "Máximo 72 horas"),
});

const revalidateShop = (slug: string) => {
  revalidatePath(`/b/${slug}`, "layout");
  revalidatePath(`/barbearias/${slug}`);
  revalidatePath("/barbearias");
};

export async function saveShopPageAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = infoSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const t = await requireTenantWrite(parsed.data.slug, "shop.settings");
  const { slug: _slug, cancelHours, ...d } = parsed.data;

  const social = {
    instagram: d.instagram ? handleOf(d.instagram) : null,
    facebook: d.facebook ? handleOf(d.facebook) : null,
    tiktok: d.tiktok ? handleOf(d.tiktok) : null,
  };
  for (const k of ["instagram", "facebook", "tiktok"] as const) {
    if (d[k] && !social[k]) return { errors: { [k]: ["Use só o @usuário ou o link do perfil"] } };
  }
  const amenities = [...new Set(formData.getAll("amenities").map(String).filter((a) => AMENITY_CODES.has(a)))];

  const data = {
    ...d,
    ...social,
    state: d.state?.toUpperCase() ?? null,
    amenities,
    cancelMinNoticeMinutes: cancelHours * 60,
  };
  const before = await db.barbershop.findUnique({
    where: { id: t.barbershopId },
    select: Object.fromEntries(Object.keys(data).map((k) => [k, true])) as Record<keyof typeof data, true>,
  });
  await db.barbershop.update({ where: { id: t.barbershopId }, data });
  await audit({
    action: "shop.page.update",
    resourceType: "Barbershop",
    resourceId: t.barbershopId,
    barbershopId: t.barbershopId,
    actorId: t.user.id,
    before: before ? JSON.parse(JSON.stringify(before)) : undefined,
    after: JSON.parse(JSON.stringify(data)),
  });
  revalidateShop(t.shop.slug);
  return { ok: true, message: "Página salva. Confira como ficou em “Ver página”." };
}

// ───── Imagens ─────

export type Slot = "logo" | "cover" | "gallery" | `member:${string}`;
export type UploadResult = { ok: boolean; message: string };

async function readImage(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Escolha uma imagem." } as const;
  if (file.size > MAX_IMAGE_BYTES) return { error: "Imagem grande demais (máx. 1,5 MB depois de reduzida)." } as const;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) return { error: "Formato não aceito. Use JPG, PNG ou WebP." } as const;
  const dim = (k: string) => {
    const n = Number(formData.get(k));
    return Number.isInteger(n) && n > 0 && n < 10_000 ? n : null;
  };
  return { bytes, mime, width: dim("width"), height: dim("height") } as const;
}

export async function uploadImageAction(slug: string, slot: Slot, formData: FormData): Promise<UploadResult> {
  const t = await requireTenantWrite(slug, "shop.settings");
  const img = await readImage(formData);
  if ("error" in img) return { ok: false, message: img.error ?? "Imagem inválida." };

  const memberId = slot.startsWith("member:") ? slot.slice(7) : null;
  const result = await db.$transaction(async (tx) => {
    // Trava a linha da barbearia: dois envios ao mesmo tempo não passam do limite da galeria.
    await tx.$executeRaw`SELECT 1 FROM "Barbershop" WHERE "id" = ${t.barbershopId} FOR UPDATE`;
    const shop = await tx.barbershop.findUniqueOrThrow({
      where: { id: t.barbershopId },
      select: { logoImageId: true, coverImageId: true, galleryIds: true },
    });
    if (slot === "gallery" && shop.galleryIds.length >= MAX_GALLERY) {
      return { ok: false, message: `A galeria aceita até ${MAX_GALLERY} fotos.` };
    }
    const member = memberId
      ? await tx.membership.findFirst({ where: { id: memberId, barbershopId: t.barbershopId }, select: { id: true, photoId: true } })
      : null;
    if (memberId && !member) return { ok: false, message: "Profissional não encontrado." };

    const asset = await tx.mediaAsset.create({
      data: {
        barbershopId: t.barbershopId,
        mime: img.mime,
        bytes: Buffer.from(img.bytes),
        size: img.bytes.length,
        width: img.width,
        height: img.height,
        createdById: t.user.id,
      },
      select: { id: true },
    });
    let old: string | null = null;
    if (slot === "logo") {
      old = shop.logoImageId;
      await tx.barbershop.update({ where: { id: t.barbershopId }, data: { logoImageId: asset.id } });
    } else if (slot === "cover") {
      old = shop.coverImageId;
      await tx.barbershop.update({ where: { id: t.barbershopId }, data: { coverImageId: asset.id } });
    } else if (slot === "gallery") {
      await tx.barbershop.update({ where: { id: t.barbershopId }, data: { galleryIds: { push: asset.id } } });
    } else if (member) {
      old = member.photoId;
      await tx.membership.update({ where: { id: member.id }, data: { photoId: asset.id } });
    }
    if (old) await tx.mediaAsset.deleteMany({ where: { id: old, barbershopId: t.barbershopId } });
    return { ok: true, message: "Imagem enviada." };
  });

  if (result.ok) {
    await audit({
      action: "shop.image.upload",
      resourceType: "Barbershop",
      resourceId: t.barbershopId,
      barbershopId: t.barbershopId,
      actorId: t.user.id,
      after: { slot },
    });
    revalidateShop(t.shop.slug);
  }
  return result;
}

export async function removeImageAction(slug: string, slot: Slot, assetId?: string): Promise<UploadResult> {
  const t = await requireTenantWrite(slug, "shop.settings");
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "Barbershop" WHERE "id" = ${t.barbershopId} FOR UPDATE`;
    const shop = await tx.barbershop.findUniqueOrThrow({
      where: { id: t.barbershopId },
      select: { logoImageId: true, coverImageId: true, galleryIds: true },
    });
    let target: string | null = null;
    if (slot === "logo") {
      target = shop.logoImageId;
      await tx.barbershop.update({ where: { id: t.barbershopId }, data: { logoImageId: null } });
    } else if (slot === "cover") {
      target = shop.coverImageId;
      await tx.barbershop.update({ where: { id: t.barbershopId }, data: { coverImageId: null } });
    } else if (slot === "gallery" && assetId && shop.galleryIds.includes(assetId)) {
      target = assetId;
      await tx.barbershop.update({ where: { id: t.barbershopId }, data: { galleryIds: shop.galleryIds.filter((g) => g !== assetId) } });
    } else if (slot.startsWith("member:")) {
      const m = await tx.membership.findFirst({
        where: { id: slot.slice(7), barbershopId: t.barbershopId },
        select: { id: true, photoId: true },
      });
      if (m) {
        target = m.photoId;
        await tx.membership.update({ where: { id: m.id }, data: { photoId: null } });
      }
    }
    if (target) await tx.mediaAsset.deleteMany({ where: { id: target, barbershopId: t.barbershopId } });
  });
  revalidateShop(t.shop.slug);
  return { ok: true, message: "Imagem removida." };
}

/** Move uma foto da galeria uma posição para a esquerda (-1) ou para a direita (1). */
export async function moveGalleryAction(slug: string, assetId: string, dir: -1 | 1): Promise<UploadResult> {
  const t = await requireTenantWrite(slug, "shop.settings");
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "Barbershop" WHERE "id" = ${t.barbershopId} FOR UPDATE`;
    const shop = await tx.barbershop.findUniqueOrThrow({ where: { id: t.barbershopId }, select: { galleryIds: true } });
    const ids = [...shop.galleryIds];
    const i = ids.indexOf(assetId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await tx.barbershop.update({ where: { id: t.barbershopId }, data: { galleryIds: ids } });
  });
  revalidateShop(t.shop.slug);
  return { ok: true, message: "" };
}

// ───── Equipe na página ─────

const memberSchema = z.object({
  slug: z.string(),
  membershipId: z.string().min(1),
  displayName: opt(60),
  bio: opt(280),
});

export async function saveMemberProfileAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = memberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };
  const t = await requireTenantWrite(parsed.data.slug, "shop.settings");
  const r = await db.membership.updateMany({
    where: { id: parsed.data.membershipId, barbershopId: t.barbershopId },
    data: { displayName: parsed.data.displayName, bio: parsed.data.bio },
  });
  if (!r.count) return { message: "Profissional não encontrado." };
  revalidateShop(t.shop.slug);
  return { ok: true, message: "Perfil salvo." };
}
