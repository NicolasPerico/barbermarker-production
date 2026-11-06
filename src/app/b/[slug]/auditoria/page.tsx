import type { Metadata } from "next";
import { db } from "@/lib/db";
import { requireTenant } from "@/lib/tenant/guard";

export const metadata: Metadata = { title: "Auditoria" };

const LABELS: Record<string, string> = {
  "barbershop.create": "Barbearia criada",
  "barbershop.status.change": "Situação da barbearia alterada",
  "staff.invite": "Convite criado",
  "staff.invite.cancel": "Convite cancelado",
  "staff.invite.accept": "Convite aceito",
  "staff.permissions.update": "Grupos ou permissões de uma pessoa alterados",
  "staff.suspend": "Acesso suspenso",
  "staff.reactivate": "Acesso reativado",
  "staff.remove": "Pessoa removida da barbearia",
  "group.create": "Grupo criado",
  "group.update": "Grupo alterado",
  "group.delete": "Grupo apagado",
};

export default async function AuditPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await requireTenant(slug, "audit.view");

  const logs = await db.auditLog.findMany({
    where: { barbershopId: t.barbershopId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { actor: { select: { name: true } } },
  });

  return (
    <>
      <h1 className="font-display text-4xl font-bold">Auditoria</h1>
      <p className="mt-2 text-neutral-400">As 100 ações mais recentes feitas nesta barbearia.</p>

      {logs.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-ink-600 p-6 text-neutral-400">
          Nada registrado ainda. As alterações de equipe, grupos e permissões aparecem aqui.
        </p>
      ) : (
        <ul className="mt-8 grid gap-2">
          {logs.map((l) => (
            <li key={l.id} className="rounded-md border border-ink-600 bg-ink-800 px-4 py-3">
              <p className="text-[15px]">{LABELS[l.action] ?? l.action}</p>
              <p className="text-sm text-neutral-400">
                {l.actor?.name ?? "Sistema"} · {l.createdAt.toLocaleString("pt-BR", { timeZone: t.shop.timezone })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
