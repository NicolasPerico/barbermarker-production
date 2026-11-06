import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PERMISSIONS } from "../src/lib/permissions/catalog";

const prisma = new PrismaClient();

async function main() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { module: p.module, description: p.description },
      create: p,
    });
  }

  // Planos iniciais: só cria. Preços e limites mudados na administração não são sobrescritos.
  const plans = [
    { code: "essencial", name: "Essencial", description: "Para quem trabalha sozinho ou em dupla.", priceCents: 5990, maxProfessionals: 2, maxAppointmentsPerMonth: 300, maxProducts: 50, features: ["stock"], isDefault: false, sortOrder: 1 },
    { code: "profissional", name: "Profissional", description: "Equipe pequena com financeiro e relatórios.", priceCents: 11990, maxProfessionals: 6, maxAppointmentsPerMonth: 1500, maxProducts: 500, features: ["stock", "finance", "reports"], isDefault: true, sortOrder: 2 },
    { code: "premium", name: "Premium", description: "Sem limites, para barbearias grandes.", priceCents: 21990, maxProfessionals: null, maxAppointmentsPerMonth: null, maxProducts: null, features: ["stock", "finance", "reports"], isDefault: false, sortOrder: 3 },
  ];
  for (const p of plans) await prisma.plan.upsert({ where: { code: p.code }, update: {}, create: p });

  const email = (process.env.SEED_ADMIN_EMAIL ?? "").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  if (email && password) {
    await prisma.user.upsert({
      where: { email },
      update: { isPlatformAdmin: true },
      create: {
        name: "Administrador BarberMarker",
        email,
        passwordHash: await bcrypt.hash(password, 12),
        isPlatformAdmin: true,
        emailVerifiedAt: new Date(),
      },
    });
  }
  console.log(`Catálogo com ${PERMISSIONS.length} permissões gravado.`);
}

main().finally(() => prisma.$disconnect());
