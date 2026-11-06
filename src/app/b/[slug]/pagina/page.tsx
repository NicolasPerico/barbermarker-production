import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { ActionForm } from "@/components/forms/ActionForm";
import { GalleryManager, ImageUpload } from "@/components/shop/ImageUpload";
import { Icon } from "@/components/ui/Icon";
import { ACCENTS, AMENITIES, completeness } from "@/lib/shop/theme";
import { MAX_GALLERY, mediaUrl } from "@/lib/shop/media";
import { moveGalleryAction, removeImageAction, saveMemberProfileAction, saveShopPageAction, uploadImageAction } from "./actions";

export const metadata: Metadata = { title: "Página da barbearia" };

function Section({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-600 bg-ink-800/60 p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      {desc && <p className="mt-1 text-sm text-neutral-400">{desc}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Input({ label, name, defaultValue, placeholder, hint, ...rest }: { label: string; name: string; defaultValue?: string | number | null; placeholder?: string; hint?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "defaultValue">) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm text-neutral-300">{label}</label>
      <input id={name} name={name} defaultValue={defaultValue ?? ""} placeholder={placeholder} className="field" {...rest} />
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </div>
  );
}

export default async function ShopPageSettings({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await requireTenant(slug, "shop.settings");
  const s = t.shop;

  const team = await db.membership.findMany({
    where: { barbershopId: t.barbershopId, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true, displayName: true, bio: true, photoId: true, role: true, user: { select: { name: true } } },
  });
  const score = completeness({ ...s, teamWithPhoto: team.filter((m) => m.photoId).length, team: team.length });

  const up = (slot: Parameters<typeof uploadImageAction>[1]) => uploadImageAction.bind(null, slug, slot);
  const rm = (slot: Parameters<typeof removeImageAction>[1]) => removeImageAction.bind(null, slug, slot);
  const removeGallery = async (id: string) => {
    "use server";
    return removeImageAction(slug, "gallery", id);
  };
  const moveGallery = async (id: string, dir: -1 | 1) => {
    "use server";
    return moveGalleryAction(slug, id, dir);
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold">Página da barbearia</h1>
          <p className="mt-1 text-neutral-400">É a vitrine que o cliente vê ao agendar. Capriche: página completa agenda mais.</p>
        </div>
        <Link href={`/barbearias/${slug}`} target="_blank" className="btn-primary gap-2">
          Ver página <Icon name="external" size={16} />
        </Link>
      </div>

      <div className="mt-6 rounded-2xl border border-brass/30 bg-gradient-to-br from-brass/10 to-transparent p-5">
        <div className="flex items-center justify-between gap-4">
          <p className="font-semibold">Sua página está {score.percent}% completa</p>
          <span className="font-display text-3xl font-bold text-brass-300">{score.percent}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuenow={score.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Página completa">
          <div className="h-full rounded-full bg-brass transition-all duration-700" style={{ width: `${score.percent}%` }} />
        </div>
        {score.tips.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2 text-sm text-neutral-300">
            {score.tips.slice(0, 4).map((tip) => (
              <li key={tip} className="rounded-full border border-ink-600 px-3 py-1">{tip}</li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 grid gap-6">
        <Section title="Imagens" desc="Logo e capa aparecem no topo da página e na lista de barbearias.">
          <div className="grid gap-6">
            <ImageUpload label="Logo" hint="Quadrado, de preferência com fundo. Até 512 px." shape="circle" maxDim={512} keepPng src={mediaUrl(s.logoImageId)} upload={up("logo")} remove={rm("logo")} />
            <ImageUpload label="Foto de capa" hint="Horizontal (ex.: 1600 × 600). Mostre o ambiente da barbearia." shape="wide" maxDim={1800} src={mediaUrl(s.coverImageId)} upload={up("cover")} remove={rm("cover")} />
          </div>
        </Section>

        <ActionForm action={saveShopPageAction} submitLabel="Salvar página" className="grid gap-6">
          <input type="hidden" name="slug" value={slug} />

          <Section title="Identidade">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Nome" name="name" defaultValue={s.name} required />
              <Input label="Slogan" name="tagline" defaultValue={s.tagline} placeholder="Tradição e estilo desde 2010" maxLength={90} />
              <div className="sm:col-span-2">
                <label htmlFor="description" className="mb-1.5 block text-sm text-neutral-300">Sobre a barbearia</label>
                <textarea id="description" name="description" defaultValue={s.description ?? ""} rows={5} maxLength={1200} className="field" placeholder="Conte a história, o estilo da casa, o que torna a experiência especial…" />
              </div>
            </div>
            <fieldset className="mt-5">
              <legend className="mb-2 text-sm text-neutral-300">Cor de destaque da página</legend>
              <div className="flex flex-wrap gap-3">
                {Object.entries(ACCENTS).map(([k, a]) => (
                  <label key={k} className="cursor-pointer" title={a.label}>
                    <input type="radio" name="accentColor" value={k} defaultChecked={s.accentColor === k} className="peer sr-only" />
                    <span className="flex items-center gap-2 rounded-full border border-ink-600 py-1.5 pl-1.5 pr-3 text-sm transition-all peer-checked:border-bone peer-checked:bg-ink-700 peer-focus-visible:ring-2 peer-focus-visible:ring-brass">
                      <span className="h-6 w-6 rounded-full" style={{ background: a.hex }} />
                      {a.label}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </Section>

          <Section title="Contato e redes" desc="Os botões de WhatsApp e redes sociais aparecem na página.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="WhatsApp" name="whatsapp" defaultValue={s.whatsapp} placeholder="(11) 98888-7777" inputMode="tel" />
              <Input label="Telefone" name="phone" defaultValue={s.phone} placeholder="(11) 3333-4444" inputMode="tel" />
              <Input label="E-mail" name="email" type="email" defaultValue={s.email} />
              <Input label="Instagram" name="instagram" defaultValue={s.instagram} placeholder="@suabarbearia" />
              <Input label="Facebook" name="facebook" defaultValue={s.facebook} placeholder="suabarbearia" />
              <Input label="TikTok" name="tiktok" defaultValue={s.tiktok} placeholder="@suabarbearia" />
            </div>
          </Section>

          <Section title="Endereço" desc="Gera o botão &ldquo;Como chegar&rdquo; no Google Maps.">
            <div className="grid gap-4 sm:grid-cols-6">
              <div className="sm:col-span-6">
                <Input label="Rua e número" name="addressLine" defaultValue={s.addressLine} placeholder="Rua das Flores, 120 - Centro" />
              </div>
              <div className="sm:col-span-3">
                <Input label="Cidade" name="city" defaultValue={s.city} />
              </div>
              <div className="sm:col-span-1">
                <Input label="UF" name="state" defaultValue={s.state} maxLength={2} />
              </div>
              <div className="sm:col-span-2">
                <Input label="CEP" name="postalCode" defaultValue={s.postalCode} inputMode="numeric" />
              </div>
            </div>
          </Section>

          <Section title="Comodidades" desc="Marque o que o cliente encontra na barbearia.">
            <div className="flex flex-wrap gap-2">
              {AMENITIES.map((a) => (
                <label key={a.code} className="cursor-pointer">
                  <input type="checkbox" name="amenities" value={a.code} defaultChecked={s.amenities.includes(a.code)} className="peer sr-only" />
                  <span className="flex items-center gap-2 rounded-full border border-ink-600 px-3.5 py-2 text-sm text-neutral-300 transition-all hover:border-brass/60 peer-checked:border-brass peer-checked:bg-brass/15 peer-checked:text-brass-300 peer-focus-visible:ring-2 peer-focus-visible:ring-brass">
                    <Icon name={a.icon} size={16} />
                    {a.label}
                  </span>
                </label>
              ))}
            </div>
          </Section>

          <Section title="Política de cancelamento">
            <div className="sm:max-w-xs">
              <Input
                label="Cliente pode cancelar pelo app até (horas antes)"
                name="cancelHours"
                type="number"
                min={0}
                max={72}
                defaultValue={Math.round(s.cancelMinNoticeMinutes / 60)}
                hint="0 = pode cancelar até a hora do atendimento."
              />
            </div>
          </Section>
        </ActionForm>

        <Section title="Galeria" desc="Fotos dos seus trabalhos. Passe o mouse sobre uma foto para reordenar ou remover.">
          <GalleryManager
            items={s.galleryIds.map((id) => ({ id, src: mediaUrl(id)! }))}
            max={MAX_GALLERY}
            upload={up("gallery")}
            remove={removeGallery}
            move={moveGallery}
          />
        </Section>

        <Section title="Equipe na página" desc="Foto, nome de exibição e uma frase sobre cada profissional. Aparece na escolha do profissional ao agendar.">
          <ul className="grid gap-5">
            {team.map((m) => (
              <li key={m.id} className="grid gap-4 rounded-xl border border-ink-700 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                <ImageUpload label={m.displayName ?? m.user.name} hint={m.role === "OWNER" ? "Proprietário" : "Profissional"} shape="circle" maxDim={512} src={mediaUrl(m.photoId)} upload={up(`member:${m.id}`)} remove={rm(`member:${m.id}`)} />
                <ActionForm action={saveMemberProfileAction} submitLabel="Salvar perfil" className="grid gap-3">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="membershipId" value={m.id} />
                  <Input label="Nome na página" name="displayName" defaultValue={m.displayName} placeholder={m.user.name} maxLength={60} />
                  <div>
                    <label htmlFor={`bio-${m.id}`} className="mb-1.5 block text-sm text-neutral-300">Sobre</label>
                    <textarea id={`bio-${m.id}`} name="bio" defaultValue={m.bio ?? ""} rows={2} maxLength={280} className="field" placeholder="Especialista em degradê e barba desenhada." />
                  </div>
                </ActionForm>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
