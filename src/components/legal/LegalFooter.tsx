import Link from "next/link";
import { legalEntity } from "@/lib/legal";

/** Rodapé com os documentos legais e o canal do encarregado de dados (LGPD, art. 41, §1º). */
export function LegalFooter({ compact = false }: { compact?: boolean }) {
  const e = legalEntity();
  return (
    <footer className={`no-print border-t border-ink-700/70 ${compact ? "mt-10" : "mt-16"}`}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-xs text-neutral-500">
        <p>
          © {new Date().getFullYear()} {e.company}
          {e.cnpj && ` · CNPJ ${e.cnpj}`}
        </p>
        <nav aria-label="Documentos legais" className="flex flex-wrap gap-x-4 gap-y-1">
          <Link href="/termos" className="hover:text-brass-300">Termos de Uso</Link>
          <Link href="/privacidade" className="hover:text-brass-300">Privacidade</Link>
          <Link href="/cookies" className="hover:text-brass-300">Cookies</Link>
          <Link href="/conta#privacidade" className="hover:text-brass-300">Seus dados</Link>
          {e.dpoEmail && (
            <a href={`mailto:${e.dpoEmail}`} className="hover:text-brass-300">
              Encarregado: {e.dpoEmail}
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
