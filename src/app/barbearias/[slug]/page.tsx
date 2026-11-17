import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { formatBRL } from "@/lib/money";
import { WEEKDAYS, fmtDateLong, fmtTime } from "@/lib/format";
import { addDays, todayIn } from "@/lib/scheduling/time";
import { whatsappLink } from "@/lib/integrations";
import { mediaUrl } from "@/lib/shop/media";
import { AMENITIES, accentHex, handleOf, mapsUrl, socialUrl } from "@/lib/shop/theme";
import { MAX_DAYS_AHEAD, availableSlots, isBookableDate } from "@/server/availability";
import { MAX_SERVICES_PER_BOOKING, bookErrorMessage } from "@/server/appointments";
import { publicShop } from "@/server/shop-page";
import { ClientShell } from "@/components/layout/ClientShell";
import { Icon } from "@/components/ui/Icon";
import { DatePicker } from "@/components/booking/DatePicker";
import { SlotPicker } from "@/components/booking/SlotPicker";
import { ShareButton, ShopGallery } from "@/components/shop/ShopExtras";
import { bookAction } from "./actions";

type SP = { servico?: string; profissional?: string; data?: string; erro?: string };
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SP> };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await publicShop((await params).slug);
  if (!p) return { title: "Barbearia" };
  const desc = p.shop.tagline ?? p.shop.description?.slice(0, 160) ?? `Agende seu horário na ${p.shop.name}.`;
  const img = mediaUrl(p.shop.coverImageId ?? p.shop.logoImageId);
  return {
    title: p.shop.name,
    description: desc,
    openGraph: { title: p.shop.name, description: desc, ...(img && { images: [img] }) },
  };
}

function Step({ n, title, done, children }: { n: number; title: string; done?: string; children: React.ReactNode }) {
  return (
    <section className="relative min-w-0 pl-12">
      <span
        className={`absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full font-display text-lg font-bold ${
          done ? "bg-[var(--accent)] text-ink" : "border border-[var(--accent)] text-[var(--accent)]"
        }`}
      >
        {done ? <Icon name="check" size={16} strokeWidth={3} /> : n}
      </span>
      <h3 className="text-lg font-semibold leading-8">
        {title}
        {done && <span className="ml-2 text-sm font-normal text-neutral-400">· {done}</span>}
      </h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const card = (active: boolean) =>
  `block rounded-xl border px-4 py-3.5 text-left transition-all duration-200 ${
    active
      ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] shadow-[0_8px_30px_-12px_var(--accent)]"
      : "border-ink-600 bg-ink-800 hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--accent)_60%,transparent)]"
  }`;

function Avatar({ photoId, name, size = 48 }: { photoId: string | null; name: string; size?: number }) {
  const src = mediaUrl(photoId);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover ring-2 ring-ink-600" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--accent)_20%,#1c1c21)] font-display font-bold text-[var(--accent)]"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {name
        .split(" ")
        .map((p) => p[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()}
    </span>
  );
}

export default async function ShopPublicPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const [p, user] = await Promise.all([publicShop(slug), getCurrentUser()]);
  if (!p) notFound();
  const { shop, services, team } = p;
  const tz = shop.timezone;
  const accent = accentHex(shop.accentColor);
  const erro = bookErrorMessage(sp.erro);

  // Vários serviços de uma vez: ?servico=a,b,c. Eles viram um "pacote" com preço e duração somados,
  // atendido pelo mesmo profissional em sequência.
  const selected = [...new Set((sp.servico ?? "").split(","))]
    .map((id) => services.find((s) => s.id === id))
    .filter((s) => s !== undefined)
    .slice(0, MAX_SERVICES_PER_BOOKING);
  const selectedIds = selected.map((s) => s.id);
  const service = selected.length
    ? {
        id: selectedIds.join(","),
        name: selected.map((s) => s.name).join(" + "),
        priceCents: selected.reduce((sum, s) => sum + s.priceCents, 0),
        durationMinutes: selected.reduce((sum, s) => sum + s.durationMinutes, 0),
      }
    : undefined;
  const toggleService = (id: string) =>
    (selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id].slice(0, MAX_SERVICES_PER_BOOKING)).join(",");
  // Só aparece quem faz TODOS os serviços escolhidos.
  const pros = service ? team.filter((m) => selectedIds.every((id) => m.serviceIds.includes(id))) : [];
  // Com um profissional só, ele já vem escolhido.
  const choice =
    sp.profissional === "any" && pros.length > 1
      ? "any"
      : (pros.find((m) => m.id === sp.profissional)?.id ?? (pros.length === 1 ? pros[0].id : undefined));
  const today = todayIn(tz);
  const date = sp.data && isBookableDate(sp.data, tz) ? sp.data : today;

  // "Qualquer profissional": junta os horários de todos e, para cada hora, usa o primeiro livre.
  let slots: { time: string; membershipId: string; proName: string }[] = [];
  if (service && choice && p.bookable) {
    const targets = choice === "any" ? pros : pros.filter((m) => m.id === choice);
    const lists = await Promise.all(
      targets.map(async (m) => ({
        m,
        slots: await availableSlots(db, { barbershopId: shop.id, timezone: tz, membershipId: m.id, durationMin: service.durationMinutes, date }),
      })),
    );
    const byTime = new Map<number, (typeof targets)[number]>();
    for (const l of lists) for (const s of l.slots) if (!byTime.has(+s)) byTime.set(+s, l.m);
    slots = [...byTime]
      .sort((a, b) => a[0] - b[0])
      .map(([ms, m]) => ({ time: fmtTime(new Date(ms), tz), membershipId: m.id, proName: m.name }));
  }

  const link = (q: Partial<SP>, hash = "#agendar") => {
    const u = new URLSearchParams();
    const merged = { servico: service?.id, profissional: choice, data: date, ...q };
    for (const [k, v] of Object.entries(merged)) if (v) u.set(k, v);
    return `/barbearias/${slug}?${u.toString()}${hash}`;
  };
  const baseNoDate = (() => {
    const u = new URLSearchParams();
    if (service) u.set("servico", service.id);
    if (choice) u.set("profissional", choice);
    return `/barbearias/${slug}?${u.toString()}`;
  })();

  const address = [shop.addressLine, shop.city && shop.state ? `${shop.city} - ${shop.state}` : shop.city].filter(Boolean).join(", ") || null;
  const maps = mapsUrl([shop.addressLine, shop.city, shop.state, shop.postalCode]);
  const wa = whatsappLink(shop.whatsapp ?? shop.phone, `Olá! Vi a página da ${shop.name} no BarberMarker.`);
  const ig = handleOf(shop.instagram);
  const fb = handleOf(shop.facebook);
  const tk = handleOf(shop.tiktok);
  const cover = mediaUrl(shop.coverImageId);
  const logo = mediaUrl(shop.logoImageId);
  const gallery = shop.galleryIds.map((id) => mediaUrl(id)!);
  const amenities = AMENITIES.filter((a) => shop.amenities.includes(a.code));
  const closedWeekdays = shop.hours.length ? [0, 1, 2, 3, 4, 5, 6].filter((d) => !shop.hours.some((h) => h.weekday === d)) : [];
  const byCategory = new Map<string, typeof services>();
  for (const s of services) {
    const k = s.category ?? "Serviços";
    byCategory.set(k, [...(byCategory.get(k) ?? []), s]);
  }
  const minPrice = services.length ? Math.min(...services.map((s) => s.priceCents)) : null;
  const proName = choice === "any" ? "Qualquer profissional" : pros.find((m) => m.id === choice)?.name;

  return (
    <ClientShell wide>
      <div style={{ "--accent": accent } as React.CSSProperties}>
        {/* ───── Capa ───── */}
        <section className="relative -mx-5 -mt-8 overflow-hidden sm:mx-0 sm:mt-0 sm:rounded-3xl">
          <div className="relative h-56 sm:h-72">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={cover} alt="" className="h-full w-full object-cover" />
            ) : (
              <div
                className="h-full w-full"
                style={{
                  background: `radial-gradient(circle at 20% 20%, color-mix(in srgb, ${accent} 45%, transparent), transparent 55%), repeating-linear-gradient(135deg, #131316 0 18px, #17171b 18px 36px)`,
                }}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-transparent" />
          </div>
          <div className="relative -mt-24 px-5 pb-6 sm:px-8">
            <div className="flex flex-wrap items-end gap-5">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt={`Logo da ${shop.name}`} className="h-24 w-24 rounded-2xl border-4 border-ink bg-ink-800 object-cover shadow-xl sm:h-28 sm:w-28" />
              ) : (
                <span className="flex h-24 w-24 items-center justify-center rounded-2xl border-4 border-ink bg-[var(--accent)] font-display text-4xl font-bold text-ink shadow-xl sm:h-28 sm:w-28">
                  {shop.name.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                {p.open && (
                  <span
                    className={`mb-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      p.open.open ? (p.open.closingSoon ? "bg-amber-500/20 text-amber-300" : "bg-emerald-500/20 text-emerald-300") : "bg-ink-700 text-neutral-300"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${p.open.open ? "animate-pulse bg-current" : "bg-neutral-500"}`} />
                    {p.open.open
                      ? `${p.open.closingSoon ? "Fecha em breve" : "Aberto agora"} · até ${p.open.until}`
                      : p.open.next
                        ? `Fechado · abre ${p.open.next.label} às ${p.open.next.at}`
                        : "Fechado"}
                  </span>
                )}
                <h1 className="font-display text-4xl font-bold leading-none sm:text-5xl">{shop.name}</h1>
                {shop.tagline && <p className="mt-2 text-lg text-neutral-300">{shop.tagline}</p>}
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-neutral-400">
                  {address && (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="mapPin" size={15} /> {address}
                    </span>
                  )}
                  {p.completed >= 10 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name="scissors" size={15} /> {p.completed.toLocaleString("pt-BR")} atendimentos pelo app
                    </span>
                  )}
                  {minPrice !== null && <span>A partir de {formatBRL(minPrice)}</span>}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <a href="#agendar" className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-2.5 text-sm font-bold text-ink transition-all hover:brightness-110">
                <Icon name="calendar" size={17} /> Agendar horário
              </a>
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-ink/50 px-4 py-2.5 text-sm font-semibold text-emerald-300 backdrop-blur transition-colors hover:border-emerald-400">
                  <Icon name="whatsapp" size={18} /> WhatsApp
                </a>
              )}
              {maps && (
                <a href={maps} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-ink/50 px-4 py-2.5 text-sm font-semibold backdrop-blur transition-colors hover:border-[var(--accent)]">
                  <Icon name="mapPin" size={17} /> Como chegar
                </a>
              )}
              <ShareButton title={shop.name} path={`/barbearias/${slug}`} />
            </div>
          </div>
        </section>

        {erro && (
          <p role="alert" className="mt-6 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {erro}
          </p>
        )}

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 content-start gap-10">
            {/* ───── Agendamento ───── */}
            <section id="agendar" className="min-w-0 scroll-mt-24 rounded-3xl border border-ink-600 bg-ink-900/60 p-5 sm:p-7">
              <h2 className="font-display text-3xl font-bold">Agende seu horário</h2>
              {!p.bookable ? (
                <p className="mt-4 rounded-xl border border-dashed border-ink-600 p-5 text-neutral-300">
                  Esta barbearia não está recebendo agendamentos pelo app no momento.{wa && " Fale com ela pelo WhatsApp."}
                </p>
              ) : services.length === 0 ? (
                <p className="mt-4 text-neutral-400">Esta barbearia ainda não tem serviços disponíveis.</p>
              ) : (
                <div className="mt-6 grid gap-8">
                  <Step
                    n={1}
                    title={selected.length > 1 ? "Escolha os serviços" : "Escolha o serviço"}
                    done={service ? `${service.name}, ${formatBRL(service.priceCents)} · ${service.durationMinutes} min` : undefined}
                  >
                    <p className="-mt-1 mb-3 text-sm text-neutral-500">
                      Toque em mais de um para somar (ex.: corte + barba). Toque de novo para tirar.
                    </p>
                    <div className="grid gap-5">
                      {[...byCategory].map(([cat, list]) => (
                        <div key={cat}>
                          {byCategory.size > 1 && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">{cat}</p>}
                          <ul className="grid gap-2 sm:grid-cols-2">
                            {list.map((s) => (
                              <li key={s.id}>
                                <Link
                                  href={link({ servico: toggleService(s.id), profissional: undefined })}
                                  scroll={false}
                                  aria-pressed={selectedIds.includes(s.id)}
                                  className={card(selectedIds.includes(s.id))}
                                >
                                  <span className="flex items-start justify-between gap-3">
                                    <span className="flex items-center gap-2 font-semibold">
                                      <span
                                        aria-hidden
                                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                                          selectedIds.includes(s.id) ? "border-[var(--accent)] bg-[var(--accent)] text-ink" : "border-ink-600"
                                        }`}
                                      >
                                        {selectedIds.includes(s.id) && <Icon name="check" size={13} strokeWidth={3} />}
                                      </span>
                                      {s.name}
                                    </span>
                                    <span className="font-display text-lg font-bold text-[var(--accent)]">{formatBRL(s.priceCents)}</span>
                                  </span>
                                  {s.description && <span className="mt-0.5 block text-sm text-neutral-400">{s.description}</span>}
                                  <span className="mt-1 inline-flex items-center gap-1 text-xs text-neutral-500">
                                    <Icon name="clock" size={13} /> {s.durationMinutes} min
                                  </span>
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </Step>

                  {service && (
                    <Step n={2} title="Com quem?" done={proName}>
                      {pros.length === 0 && (
                        <p className="rounded-xl border border-dashed border-ink-600 p-4 text-sm text-neutral-300">
                          Nenhum profissional faz todos esses serviços juntos. Tire algum serviço da seleção ou marque em horários separados.
                        </p>
                      )}
                      <ul className="flex flex-wrap gap-2">
                        {pros.length > 1 && (
                          <li>
                            <Link href={link({ profissional: "any" })} scroll={false} className={`${card(choice === "any")} flex items-center gap-3`}>
                              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ink-700 text-[var(--accent)]">
                                <Icon name="sparkle" />
                              </span>
                              <span>
                                <span className="block font-semibold">Qualquer um</span>
                                <span className="text-xs text-neutral-500">Mais horários</span>
                              </span>
                            </Link>
                          </li>
                        )}
                        {pros.map((m) => (
                          <li key={m.id}>
                            <Link href={link({ profissional: m.id })} scroll={false} className={`${card(choice === m.id)} flex items-center gap-3`}>
                              <Avatar photoId={m.photoId} name={m.name} size={44} />
                              <span className="max-w-[12rem]">
                                <span className="block font-semibold">{m.name}</span>
                                {m.bio && <span className="line-clamp-1 text-xs text-neutral-500">{m.bio}</span>}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </Step>
                  )}

                  {service && choice && (
                    <Step n={3} title="Dia e horário">
                      <DatePicker value={date} min={today} max={addDays(today, MAX_DAYS_AHEAD)} baseHref={baseNoDate} closedWeekdays={closedWeekdays} />
                      <p className="mb-3 mt-5 text-[15px] font-semibold first-letter:uppercase">{fmtDateLong(date)}</p>
                      {slots.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-ink-600 p-5">
                          <p className="text-neutral-300">Nenhum horário livre neste dia.</p>
                          <Link href={link({ data: addDays(date, 1) })} scroll={false} className="btn-ghost mt-3">
                            Ver o dia seguinte
                          </Link>
                        </div>
                      ) : (
                        <SlotPicker
                          key={`${date}-${choice}-${service.id}`}
                          slots={slots}
                          action={bookAction}
                          loggedIn={!!user}
                          nextPath={link({}, "#agendar")}
                          hidden={{ slug, serviceIds: service.id, choice, date }}
                          summary={{
                            shopName: shop.name,
                            address,
                            serviceName: service.name,
                            price: formatBRL(service.priceCents),
                            duration: service.durationMinutes,
                            dateLabel: fmtDateLong(date),
                          }}
                        />
                      )}
                    </Step>
                  )}
                </div>
              )}
            </section>

            {shop.description && (
              <section>
                <h2 className="font-display text-3xl font-bold">Sobre</h2>
                <p className="mt-3 whitespace-pre-line leading-relaxed text-neutral-300">{shop.description}</p>
              </section>
            )}

            {gallery.length > 0 && (
              <section>
                <h2 className="font-display text-3xl font-bold">Nossos trabalhos</h2>
                <div className="mt-4">
                  <ShopGallery images={gallery} shopName={shop.name} />
                </div>
              </section>
            )}

            {team.length > 0 && (
              <section>
                <h2 className="font-display text-3xl font-bold">Equipe</h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {team.map((m) => (
                    <li key={m.id} className="flex items-center gap-4 rounded-2xl border border-ink-600 bg-ink-800/60 p-4">
                      <Avatar photoId={m.photoId} name={m.name} size={64} />
                      <div className="min-w-0">
                        <p className="font-semibold">{m.name}</p>
                        {m.bio && <p className="text-sm text-neutral-400">{m.bio}</p>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* ───── Lateral: informações ───── */}
          <aside className="grid content-start gap-4 lg:sticky lg:top-24">
            {shop.hours.length > 0 && (
              <div className="rounded-2xl border border-ink-600 bg-ink-800/60 p-5">
                <h2 className="flex items-center gap-2 font-semibold">
                  <Icon name="clock" size={18} className="text-[var(--accent)]" /> Horário de funcionamento
                </h2>
                <ul className="mt-3 grid gap-1 text-sm">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                    const h = shop.hours.find((x) => x.weekday === d);
                    const isToday = d === p.weekday;
                    return (
                      <li key={d} className={`flex justify-between rounded-md px-2 py-1 ${isToday ? "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] font-semibold text-bone" : "text-neutral-400"}`}>
                        <span>{WEEKDAYS[d]}{isToday && " (hoje)"}</span>
                        <span className="tabular-nums">{h ? `${h.opensAt} – ${h.closesAt}` : "Fechado"}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {(address || shop.phone || shop.email || wa || ig || fb || tk) && (
            <div className="rounded-2xl border border-ink-600 bg-ink-800/60 p-5">
              <h2 className="font-semibold">Contato</h2>
              <ul className="mt-3 grid gap-2.5 text-sm">
                {address && (
                  <li className="flex items-start gap-2.5 text-neutral-300">
                    <Icon name="mapPin" size={17} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                    <span>
                      {address}
                      {maps && (
                        <a href={maps} target="_blank" rel="noopener noreferrer" className="block text-[var(--accent)] hover:underline">
                          Abrir no mapa
                        </a>
                      )}
                    </span>
                  </li>
                )}
                {shop.phone && (
                  <li>
                    <a href={`tel:${shop.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-2.5 text-neutral-300 hover:text-bone">
                      <Icon name="phone" size={17} className="text-[var(--accent)]" /> {shop.phone}
                    </a>
                  </li>
                )}
                {shop.email && (
                  <li>
                    <a href={`mailto:${shop.email}`} className="flex items-center gap-2.5 text-neutral-300 hover:text-bone">
                      <Icon name="mail" size={17} className="text-[var(--accent)]" /> {shop.email}
                    </a>
                  </li>
                )}
              </ul>
              {(wa || ig || fb || tk) && (
                <div className="mt-4 flex gap-2">
                  {wa && <Social href={wa} label="WhatsApp" icon="whatsapp" className="hover:bg-emerald-500 hover:text-ink" />}
                  {ig && <Social href={socialUrl.instagram(ig)} label="Instagram" icon="instagram" className="hover:bg-gradient-to-tr hover:from-amber-400 hover:via-pink-500 hover:to-violet-600 hover:text-white" />}
                  {fb && <Social href={socialUrl.facebook(fb)} label="Facebook" icon="facebook" className="hover:bg-blue-600 hover:text-white" />}
                  {tk && <Social href={socialUrl.tiktok(tk)} label="TikTok" icon="tiktok" className="hover:bg-bone hover:text-ink" />}
                </div>
              )}
            </div>
            )}

            {amenities.length > 0 && (
              <div className="rounded-2xl border border-ink-600 bg-ink-800/60 p-5">
                <h2 className="font-semibold">Comodidades</h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {amenities.map((a) => (
                    <li key={a.code} className="inline-flex items-center gap-1.5 rounded-full border border-ink-600 px-3 py-1.5 text-sm text-neutral-300">
                      <Icon name={a.icon} size={15} className="text-[var(--accent)]" /> {a.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {shop.cancelMinNoticeMinutes > 0 && (
              <p className="px-1 text-xs text-neutral-500">
                Cancelamento pelo app até {Math.round(shop.cancelMinNoticeMinutes / 60)}h antes do horário.
              </p>
            )}
          </aside>
        </div>
      </div>
    </ClientShell>
  );
}

function Social({ href, label, icon, className }: { href: string; label: string; icon: "whatsapp" | "instagram" | "facebook" | "tiktok"; className: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 items-center justify-center rounded-full border border-ink-600 text-neutral-300 transition-all hover:-translate-y-0.5 hover:border-transparent ${className}`}
    >
      <Icon name={icon} size={20} />
    </a>
  );
}
