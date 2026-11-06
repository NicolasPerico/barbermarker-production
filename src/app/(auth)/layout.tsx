import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden border-r border-ink-700 bg-ink-900 p-12 lg:flex lg:flex-col lg:justify-between">
        <Logo />
        <div className="max-w-md">
          <h1 className="font-display text-6xl font-bold leading-[0.95] text-bone">
            A agenda cheia começa numa agenda organizada.
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-neutral-400">
            Horários, equipe, estoque e caixa da sua barbearia em um só lugar.
          </p>
        </div>
        <p className="text-sm text-neutral-500">NPEX Digital Solutions</p>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 top-0 h-full w-48 -skew-x-12 opacity-[0.07]"
          style={{ background: "repeating-linear-gradient(135deg,#D9A441 0 18px,transparent 18px 44px)" }}
        />
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo />
          </div>
          {children}
          <nav aria-label="Documentos legais" className="mt-12 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
            <Link href="/termos" className="hover:text-brass-300">Termos de Uso</Link>
            <Link href="/privacidade" className="hover:text-brass-300">Privacidade</Link>
            <Link href="/cookies" className="hover:text-brass-300">Cookies</Link>
          </nav>
        </div>
      </section>
    </main>
  );
}
