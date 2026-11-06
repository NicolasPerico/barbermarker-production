import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Missing } from "@/components/legal/LegalPage";
import { LEGAL_DOCS, legalEntity } from "@/lib/legal";

export const metadata: Metadata = { title: "Termos de Uso", description: "Regras de uso do BarberMarker para clientes e barbearias." };
// Dados do controlador vêm do ambiente: lidos a cada acesso, não congelados no build.
export const dynamic = "force-dynamic";

export default function TermsPage() {
  const e = legalEntity();
  const support = e.supportEmail ? <a href={`mailto:${e.supportEmail}`}>{e.supportEmail}</a> : <Missing what="e-mail de suporte" env="SUPPORT_EMAIL" />;

  return (
    <LegalPage
      title="Termos de Uso"
      version={LEGAL_DOCS.terms.version}
      intro={
        <p>
          Estes termos regem o uso do <strong>BarberMarker</strong>, plataforma de agendamento e gestão para barbearias operada por{" "}
          <strong>{e.company}</strong>
          {e.cnpj ? ` (CNPJ ${e.cnpj})` : <> (CNPJ <Missing what="CNPJ" env="LEGAL_CNPJ" />)</>}. Ao criar uma conta você declara que
          leu e concorda com estes termos e com a <Link href="/privacidade">Política de Privacidade</Link>.
        </p>
      }
      sections={[
        {
          id: "servico",
          title: "O serviço",
          body: (
            <>
              <p>O BarberMarker oferece:</p>
              <ul>
                <li><strong>a clientes:</strong> busca de barbearias, agendamento, lembretes e histórico de atendimentos, sem custo;</li>
                <li>
                  <strong>a barbearias (assinantes):</strong> agenda, equipe e permissões, serviços, produtos e estoque, vendas,
                  financeiro, relatórios e página pública, mediante assinatura de um plano.
                </li>
              </ul>
              <p>
                O BarberMarker não presta serviços de barbearia. O atendimento, o preço, a qualidade e o pagamento do serviço são de
                responsabilidade exclusiva de cada barbearia.
              </p>
            </>
          ),
        },
        {
          id: "conta",
          title: "Conta e segurança",
          body: (
            <ul>
              <li>É preciso ter 18 anos ou mais. Agendamentos para menores são feitos pela conta do responsável legal.</li>
              <li>Os dados informados devem ser verdadeiros e mantidos atualizados.</li>
              <li>A conta é pessoal. Guarde sua senha; você responde pelo que for feito com ela até nos avisar de uso indevido.</li>
              <li>Você pode excluir sua conta a qualquer momento em <Link href="/conta">Minha conta</Link>.</li>
            </ul>
          ),
        },
        {
          id: "agendamentos",
          title: "Agendamentos (clientes)",
          body: (
            <ul>
              <li>O horário é confirmado quando aparece em “Meus agendamentos”.</li>
              <li>Cada barbearia define a antecedência mínima para cancelar pelo app; depois disso, fale direto com ela.</li>
              <li>Faltas sem aviso podem ser registradas pela barbearia.</li>
              <li>Não escreva dados sensíveis (saúde, por exemplo) nas observações do agendamento.</li>
            </ul>
          ),
        },
        {
          id: "barbearias",
          title: "Uso pelas barbearias",
          body: (
            <>
              <ul>
                <li>O proprietário responde pelos acessos que concede à equipe e pelas permissões de cada pessoa.</li>
                <li>
                  As informações da página pública (fotos, textos, preços, horários) são de responsabilidade da barbearia, que garante ter
                  direito de uso sobre as imagens publicadas (inclusive de pessoas retratadas).
                </li>
                <li>É proibido usar a plataforma para spam, conteúdo ilícito ou para tratar dados de clientes fora das finalidades do atendimento.</li>
              </ul>
            </>
          ),
        },
        {
          id: "dados-barbearia",
          title: "Proteção de dados entre barbearia e BarberMarker",
          body: (
            <>
              <p>
                Em relação aos dados dos clientes e da equipe que a barbearia trata na plataforma, <strong>a barbearia é controladora</strong>{" "}
                e o <strong>BarberMarker é operador</strong> (LGPD, art. 5º, VI e VII). Por isso, o BarberMarker:
              </p>
              <ul>
                <li>trata esses dados apenas para prestar o serviço e conforme as configurações e instruções da barbearia;</li>
                <li>mantém medidas de segurança técnicas e administrativas e confidencialidade de quem tem acesso;</li>
                <li>usa apenas suboperadores necessários (hospedagem, e-mail, pagamentos) com obrigações equivalentes;</li>
                <li>ajuda a barbearia a responder pedidos de titulares e comunica incidentes de segurança sem demora indevida;</li>
                <li>ao fim do contrato, mantém os dados disponíveis para consulta e exportação e depois os elimina, salvo guarda exigida por lei.</li>
              </ul>
              <p>A barbearia, por sua vez, garante ter base legal para os dados que insere e informa seus clientes sobre o tratamento.</p>
            </>
          ),
        },
        {
          id: "assinatura",
          title: "Planos, assinatura e pagamento",
          body: (
            <ul>
              <li>Barbearias novas têm um período de teste gratuito. Depois, o uso depende de um plano pago.</li>
              <li>
                A cobrança é mensal e recorrente, por Pix, boleto ou cartão, por meio de parceiro de pagamentos. A primeira fatura vence ao
                fim do teste ou do período já pago.
              </li>
              <li>Com pagamento em atraso há carência de 7 dias; depois a barbearia fica em modo somente consulta, sem perda de dados.</li>
              <li>A troca de plano vale na hora; o novo valor entra na próxima fatura. Rebaixar não apaga dados, só limita novos cadastros.</li>
              <li>
                O cancelamento pode ser feito a qualquer momento em “Plano e assinatura”: não há multa, e o acesso continua até o fim do
                período pago. Valores de períodos já iniciados não são reembolsados, salvo previsão legal.
              </li>
              <li>Preços podem ser reajustados com aviso prévio de 30 dias.</li>
            </ul>
          ),
        },
        {
          id: "disponibilidade",
          title: "Disponibilidade e responsabilidade",
          body: (
            <ul>
              <li>Buscamos manter o serviço disponível e seguro, mas podem ocorrer interrupções para manutenção ou por falhas de terceiros.</li>
              <li>
                Não respondemos por prejuízos decorrentes do serviço prestado pela barbearia, de informações incorretas inseridas por
                usuários ou de uso indevido de senhas, nos limites da lei.
              </li>
              <li>Nada nestes termos afasta direitos garantidos pelo Código de Defesa do Consumidor.</li>
            </ul>
          ),
        },
        {
          id: "propriedade",
          title: "Propriedade intelectual",
          body: (
            <p>
              A marca, o software e o design do BarberMarker pertencem a {e.company}. Os conteúdos inseridos pelos usuários continuam sendo
              deles; ao publicá-los, concedem licença para exibição na plataforma enquanto estiverem nela.
            </p>
          ),
        },
        {
          id: "suspensao",
          title: "Suspensão e encerramento",
          body: (
            <p>
              Contas usadas em desacordo com estes termos ou com a lei podem ser suspensas, com aviso quando possível. Você pode encerrar a
              sua conta quando quiser.
            </p>
          ),
        },
        {
          id: "geral",
          title: "Disposições gerais",
          body: (
            <>
              <p>
                Estes termos podem ser atualizados. Mudanças relevantes serão avisadas e pediremos novo aceite no próximo acesso. Valem as
                leis brasileiras. Fica eleito o foro {e.city === "da sede do controlador" ? e.city : `da comarca de ${e.city}`}, ressalvado
                o direito do consumidor de propor ações no foro do seu domicílio.
              </p>
              <p>Dúvidas e suporte: {support}.</p>
            </>
          ),
        },
      ]}
    />
  );
}
