import type { Metadata } from "next";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requirePlatformAdmin } from "@/lib/auth/admin";
import { kickEmailQueue } from "@/server/email-outbox";

export const metadata: Metadata = { title: "Fila de e-mails" };

const STATUSES = ["PENDING", "SENDING", "SENT", "FAILED"] as const;
const LABEL = { PENDING: "Na fila", SENDING: "Enviando", SENT: "Enviados", FAILED: "Com falha" } as const;
const TONE = { PENDING: "text-sky-300", SENDING: "text-amber-300", SENT: "text-emerald-300", FAILED: "text-red-300" } as const;
const fmt = (d: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

/** Devolve à fila e-mails que falharam de vez (um ou todos), com as tentativas zeradas. */
async function retryAction(formData: FormData) {
  "use server";
  const admin = await requirePlatformAdmin();
  const id = String(formData.get("id") ?? "");
  const r = await db.emailOutbox.updateMany({
    where: { status: "FAILED", ...(id && { id }) },
    data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date(), lockedAt: null },
  });
  await audit({ action: "admin.email.retry", resourceType: "EmailOutbox", resourceId: id || undefined, actorId: admin.id, after: { count: r.count } });
  kickEmailQueue();
  revalidatePath("/admin/emails");
}

export default async function AdminEmails({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status) ?? "FAILED";

  const [counts, rows, oldestPending] = await Promise.all([
    db.emailOutbox.groupBy({ by: ["status"], _count: true }),
    db.emailOutbox.findMany({
      where: { status },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, toEmail: true, subject: true, template: true, attempts: true, lastError: true, createdAt: true, sentAt: true, nextAttemptAt: true, barbershop: { select: { name: true } } },
    }),
    db.emailOutbox.findFirst({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);
  const count = (s: (typeof STATUSES)[number]) => counts.find((c) => c.status === s)?._count ?? 0;
  const lagMin = oldestPending ? Math.round((Date.now() - +oldestPending.createdAt) / 60_000) : 0;

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-4xl font-bold">Fila de e-mails</h1>
      <p className="mt-1 text-neutral-400">
        Transporte: <span className="font-mono text-bone">{process.env.EMAIL_TRANSPORT ?? "console"}</span>
        {lagMin > 10 && <span className="ml-2 text-amber-300">· o mais antigo na fila espera há {lagMin} min (o cron está rodando?)</span>}
      </p>

      <nav className="mt-5 grid gap-3 sm:grid-cols-4" aria-label="Situação">
        {STATUSES.map((s) => (
          <Link key={s} href={`/admin/emails?status=${s}`} aria-current={s === status ? "page" : undefined} className={`rounded-2xl border p-4 transition-colors ${s === status ? "border-brass bg-brass/5" : "border-ink-600 hover:border-ink-500"}`}>
            <span className={`text-sm ${TONE[s]}`}>{LABEL[s]}</span>
            <span className="block font-display text-3xl font-bold tabular-nums">{count(s)}</span>
          </Link>
        ))}
      </nav>

      {status === "FAILED" && count("FAILED") > 0 && (
        <form action={retryAction} className="mt-4">
          <button className="btn-primary">Reenviar todos com falha</button>
        </form>
      )}

      <div className="bm-scroll mt-4 overflow-x-auto rounded-2xl border border-ink-600">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-ink-900 text-left text-xs uppercase tracking-wider text-neutral-500">
            <tr>
              <th className="px-4 py-3">Para</th>
              <th className="px-4 py-3">Assunto</th>
              <th className="px-4 py-3">Criado</th>
              <th className="px-4 py-3">{status === "SENT" ? "Enviado" : "Próxima tentativa"}</th>
              <th className="px-4 py-3 text-right">Tent.</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="border-t border-ink-700 align-top">
                <td className="px-4 py-3">
                  {e.toEmail}
                  {e.barbershop && <span className="block text-xs text-neutral-500">{e.barbershop.name}</span>}
                </td>
                <td className="max-w-[22rem] px-4 py-3">
                  <span className="block truncate">{e.subject}</span>
                  <span className="font-mono text-xs text-neutral-500">{e.template}</span>
                  {e.lastError && <span className="mt-1 block break-words font-mono text-xs text-red-300">{e.lastError}</span>}
                </td>
                <td className="px-4 py-3 text-neutral-400">{fmt(e.createdAt)}</td>
                <td className="px-4 py-3 text-neutral-400">{fmt(status === "SENT" ? e.sentAt : e.nextAttemptAt)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{e.attempts}</td>
                <td className="px-4 py-3 text-right">
                  {status === "FAILED" && (
                    <form action={retryAction}>
                      <input type="hidden" name="id" value={e.id} />
                      <button className="btn-ghost px-2.5 py-1 text-xs">Reenviar</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-neutral-500">Nada aqui.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
