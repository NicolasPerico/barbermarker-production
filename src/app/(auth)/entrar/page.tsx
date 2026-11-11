import type { Metadata } from "next";
import Link from "next/link";
import { safeNext } from "@/lib/safe-redirect";
import { LoginForm } from "./LoginForm";
import { LoginBackground } from "./LoginBackground";
import { Component as AboutNavigation } from "@/components/ui/sterling-gate-kinetic-navigation";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; senha?: string; conta?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const signup = next === "/painel" ? "/cadastro" : `/cadastro?next=${encodeURIComponent(next)}`;

  return (
    <>
      <LoginBackground />
      <AboutNavigation />
      <h2 className="font-display text-4xl font-bold">Entrar</h2>
      <p className="mt-2 text-neutral-400">Acesse sua conta para ver a agenda.</p>
      {sp.conta === "excluida" && (
        <p role="status" className="mt-6 rounded-md border border-brass/40 bg-brass/10 px-3.5 py-2.5 text-sm text-brass-300">
          Sua conta foi excluída e seus dados de identificação foram apagados.
        </p>
      )}
      {sp.senha === "redefinida" && (
        <p role="status" className="mt-6 rounded-md border border-brass/40 bg-brass/10 px-3.5 py-2.5 text-sm text-brass-300">
          Senha alterada. Entre com a senha nova.
        </p>
      )}
      <LoginForm next={next} />
      <p className="mt-4 text-sm">
        <Link href="/esqueci-senha" className="text-neutral-400 underline underline-offset-4 hover:text-brass-300">
          Esqueci minha senha
        </Link>
      </p>
      <p className="mt-8 text-sm text-neutral-400">
        Ainda não tem conta?{" "}
        <Link href={signup} className="text-brass-300 underline underline-offset-4">
          Criar conta
        </Link>
      </p>
    </>
  );
}
