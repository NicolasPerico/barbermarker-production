import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "./session";

/** Guarda das telas e ações da plataforma. 404 para quem não é administrador. */
export async function requirePlatformAdmin() {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  if (!user.isPlatformAdmin) notFound();
  return user;
}
