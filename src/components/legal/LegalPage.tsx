import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { fmtVersion } from "@/lib/legal";
import { LegalFooter } from "./LegalFooter";

/** Moldura dos documentos legais: legível, com sumário, versão e impressão limpa. */
export function LegalPage({
  title,
  version,
  intro,
  sections,
}: {
  title: string;
  version?: string;
  intro: React.ReactNode;
  sections: { id: string; title: string; body: React.ReactNode }[];
}) {
  return (
    <>
      <header className="border-b border-ink-700">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4">
          <Link href="/" aria-label="Início">
            <Logo />
          </Link>
          <nav className="flex gap-4 text-sm text-neutral-400">
            <Link href="/termos" className="hover:text-brass-300">Termos</Link>
            <Link href="/privacidade" className="hover:text-brass-300">Privacidade</Link>
            <Link href="/cookies" className="hover:text-brass-300">Cookies</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-10">
        <h1 className="font-display text-5xl font-bold">{title}</h1>
        {version && <p className="mt-2 text-sm text-neutral-500">Versão em vigor desde {fmtVersion(version)}</p>}
        <div className="mt-6 max-w-3xl text-[15px] leading-relaxed text-neutral-300">{intro}</div>

        <nav aria-label="Sumário" className="mt-8 rounded-2xl border border-ink-600 bg-ink-800/50 p-5">
          <p className="text-sm font-semibold">Sumário</p>
          <ol className="mt-2 grid gap-1 text-sm text-neutral-400 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="hover:text-brass-300">
                  {i + 1}. {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-10 grid gap-10">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-6">
              <h2 className="text-2xl font-semibold">
                {i + 1}. {s.title}
              </h2>
              <div className="legal-body mt-3 grid max-w-3xl gap-3 text-[15px] leading-relaxed text-neutral-300">{s.body}</div>
            </section>
          ))}
        </div>
      </main>
      <LegalFooter />
    </>
  );
}

/** Campo da empresa ainda não configurado: aparece em destaque para não ir ao ar incompleto. */
export function Missing({ what, env }: { what: string; env: string }) {
  return (
    <mark className="rounded bg-amber-500/20 px-1 text-amber-200" title={`Configure ${env} no ambiente`}>
      [{what} — configurar {env}]
    </mark>
  );
}
