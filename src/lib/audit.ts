import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type AuditInput = {
  action: string;
  resourceType: string;
  resourceId?: string;
  barbershopId?: string | null;
  actorId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/** Registro append-only. Nunca expõe update/delete de auditoria. */
export async function audit(input: AuditInput) {
  await db.auditLog.create({ data: input });
}
