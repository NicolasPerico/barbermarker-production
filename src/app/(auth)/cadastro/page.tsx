import type { Metadata } from "next";
import Link from "next/link";
import { safeNext } from "@/lib/safe-redirect";
import { RegisterForm } from "./RegisterForm";

export const metadata: Metadata = { title: "Criar conta" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const login = next === "/painel" ? "/entrar" : `/entrar?next=${encodeURIComponent(next)}`;

  return (
    <>
      <h2 className="font-display text-4xl font-bold">Criar conta</h2>
      <p className="mt-2 text-neutral-400">Uma conta serve para todas as barbearias que você frequenta.</p>
      <RegisterForm next={next} />
      <p className="mt-8 text-sm text-neutral-400">
        Já tem conta?{" "}
        <Link href={login} className="text-brass-300 underline underline-offset-4">
          Entrar
        </Link>
      </p>
    </>
  );
}
