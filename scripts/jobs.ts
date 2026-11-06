// Roda as tarefas periódicas fora do Next: `npm run jobs` (uma vez) ou `npm run jobs -- --watch` (a cada minuto).
import { db } from "../src/lib/db";
import { runScheduledJobs } from "../src/server/jobs";

const watch = process.argv.includes("--watch");

async function once() {
  const r = await runScheduledJobs();
  console.info(new Date().toLocaleTimeString("pt-BR"), JSON.stringify(r));
}

async function main() {
  await once();
  if (!watch) return;
  console.info("Rodando a cada 60 s. Ctrl+C para parar.");
  setInterval(() => {
    once().catch((e) => console.error(e));
  }, 60_000);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (!watch) await db.$disconnect();
  });
