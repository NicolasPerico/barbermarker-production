import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";

export const metadata: Metadata = { title: "Política de Cookies" };
// Dados do controlador vêm do ambiente: lidos a cada acesso, não congelados no build.
export const dynamic = "force-dynamic";

const ITEMS = [
  ["bm_session", "Cookie", "Mantém você conectado com segurança (httpOnly, não acessível a scripts).", "Até sair ou 14 dias"],
  ["bm_agenda_view", "Cookie", "Lembra a visão preferida da agenda (lista, calendário, kanban).", "1 ano"],
  ["bm:sidebar-collapsed", "Armazenamento local", "Lembra se o menu lateral está recolhido.", "Até limpar o navegador"],
  ["bm:cookie-notice", "Armazenamento local", "Lembra que você já viu o aviso de cookies.", "Até limpar o navegador"],
] as const;

export default function CookiesPage() {
  return (
    <LegalPage
      title="Política de Cookies"
      intro={
        <p>
          O BarberMarker usa <strong>apenas cookies e armazenamento essenciais</strong>: os necessários para você entrar na conta e
          para lembrar preferências de tela. Não há cookies de publicidade, de rastreamento ou de análise de terceiros, e nada é
          compartilhado com anunciantes.
        </p>
      }
      sections={[
        {
          id: "lista",
          title: "O que guardamos no seu navegador",
          body: (
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Tipo</th>
                    <th>Para quê</th>
                    <th>Duração</th>
                  </tr>
                </thead>
                <tbody>
                  {ITEMS.map(([n, t, p, d]) => (
                    <tr key={n}>
                      <td className="font-mono text-xs">{n}</td>
                      <td>{t}</td>
                      <td>{p}</td>
                      <td>{d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ),
        },
        {
          id: "controle",
          title: "Como controlar",
          body: (
            <p>
              Você pode apagar cookies e dados do site nas configurações do navegador. Sem o cookie de sessão não é possível ficar
              conectado; as preferências apenas voltam ao padrão.
            </p>
          ),
        },
        {
          id: "terceiros",
          title: "Serviços de terceiros",
          body: (
            <p>
              As fontes são servidas pelo próprio BarberMarker (sem chamadas a serviços externos). WhatsApp, Google Maps e Google Agenda
              só são acessados quando você clica nos respectivos links. A página de pagamento da assinatura é do parceiro de pagamentos,
              com a política de cookies dele. Mais detalhes na <Link href="/privacidade">Política de Privacidade</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
