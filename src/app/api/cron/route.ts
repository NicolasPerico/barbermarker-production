import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runScheduledJobs } from "@/server/jobs";

export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false; // sem segredo configurado, a rota fica fechada
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Chamado pelo agendador (Vercel Cron, cron do servidor…) com `Authorization: Bearer $CRON_SECRET`. */
async function handle(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "não autorizado" }, { status: 401 });
  const result = await runScheduledJobs();
  return NextResponse.json(result);
}

export const GET = handle;
export const POST = handle;
