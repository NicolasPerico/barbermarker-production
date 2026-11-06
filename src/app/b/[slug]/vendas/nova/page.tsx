import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";
import { fmtDayShort, fmtTime } from "@/lib/format";
import { SaleBuilder } from "./SaleBuilder";

export const metadata: Metadata = { title: "Nova venda" };

export default async function NewSalePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ agendamento?: string }>;
}) {
  const { slug } = await params;
  const { agendamento } = await searchParams;
  const t = await requireTenant(slug, "sales.create");

  const canFinalize = t.can("sales.finalize");
  const ownId = t.membership?.id ?? null;
  if (!canFinalize && !ownId) notFound();

  // Venda a partir de um atendimento concluído (botão na agenda).
  const appt = agendamento
    ? await db.appointment.findFirst({
        where: { id: agendamento, barbershopId: t.barbershopId },
        include: {
          sale: { select: { id: true } },
          service: { select: { id: true, name: true, priceCents: true } },
          client: { select: { name: true } },
        },
      })
    : null;
  if (agendamento && !appt) notFound();
  // Sem permissão ampla, só vende a partir dos próprios atendimentos.
  if (appt && !canFinalize && appt.professionalId !== ownId) notFound();

  const [services, products, members] = await Promise.all([
    db.service.findMany({
      where: { barbershopId: t.barbershopId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, priceCents: true },
    }),
    db.product.findMany({
      where: { barbershopId: t.barbershopId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, priceCents: true, stockQuantity: true, unit: true },
    }),
    db.membership.findMany({
      where: { barbershopId: t.barbershopId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      select: { id: true, displayName: true, user: { select: { name: true } } },
    }),
  ]);

  if (appt?.sale) {
    return (
      <>
        <h1 className="font-display text-4xl font-bold">Nova venda</h1>
        <p className="mt-4 text-neutral-300">Este atendimento já tem uma venda registrada.</p>
        <Link href={`/b/${slug}/vendas/${appt.sale.id}`} className="btn-primary mt-6">Abrir a venda</Link>
      </>
    );
  }
  if (appt && appt.status !== "COMPLETED") {
    return (
      <>
        <h1 className="font-display text-4xl font-bold">Nova venda</h1>
        <p className="mt-4 text-neutral-300">Conclua o atendimento na agenda antes de registrar a venda.</p>
        <Link href={`/b/${slug}/agenda`} className="btn-ghost mt-6">Ir para a agenda</Link>
      </>
    );
  }

  // O serviço do atendimento entra mesmo que tenha sido desativado depois.
  const serviceOptions =
    appt && !services.some((s) => s.id === appt.service.id) ? [appt.service, ...services] : services;
  const professionals = members.map((m) => ({ id: m.id, name: m.displayName ?? m.user.name }));
  const professionalId = appt?.professionalId ?? ownId ?? professionals[0]?.id ?? "";
  const tz = t.shop.timezone;

  return (
    <>
      <Link href={`/b/${slug}/vendas`} className="text-sm text-neutral-400 hover:text-brass-300">Voltar para vendas</Link>
      <h1 className="mt-3 font-display text-4xl font-bold">Nova venda</h1>
      {appt && (
        <p className="mt-1 text-neutral-400">
          Atendimento de {appt.client.name}, {fmtDayShort(appt.startsAt, tz)} às {fmtTime(appt.startsAt, tz)}
        </p>
      )}
      <div className="mt-8">
        <SaleBuilder
          slug={slug}
          services={serviceOptions}
          products={products.map((p) => ({ id: p.id, name: p.name, priceCents: p.priceCents, stock: p.stockQuantity, unit: p.unit }))}
          professionals={professionals}
          professionalId={professionalId}
          canChooseProfessional={canFinalize}
          canFinalize={canFinalize}
          appointmentId={appt?.id ?? null}
          appointmentPriceCents={appt?.priceCentsSnapshot ?? null}
          initial={appt ? [{ kind: "service", id: appt.service.id, quantity: 1 }] : []}
        />
      </div>
    </>
  );
}
