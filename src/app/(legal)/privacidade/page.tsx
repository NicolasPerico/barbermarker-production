import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Missing } from "@/components/legal/LegalPage";
import { LEGAL_DOCS, RETENTION, legalEntity } from "@/lib/legal";

export const metadata: Metadata = { title: "Política de Privacidade", description: "Como o BarberMarker trata dados pessoais, conforme a LGPD." };
// Dados do controlador vêm do ambiente: lidos a cada acesso, não congelados no build.
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const e = legalEntity();
  const months = (days: number) => Math.round(days / 30.4);
  const dpo = e.dpoEmail ? <a href={`mailto:${e.dpoEmail}`}>{e.dpoEmail}</a> : <Missing what="e-mail do encarregado" env="DPO_EMAIL" />;

  return (
    <LegalPage
      title="Política de Privacidade"
      version={LEGAL_DOCS.privacy.version}
      intro={
        <p>
          Esta política explica, em linguagem simples, quais dados pessoais o <strong>BarberMarker</strong> trata, por que, com quem
          compartilha, por quanto tempo guarda e como você exerce seus direitos, conforme a Lei Geral de Proteção de Dados
          (Lei nº 13.709/2018, “LGPD”).
        </p>
      }
      sections={[
        {
          id: "quem",
          title: "Quem somos e papéis no tratamento",
          body: (
            <>
              <p>
                O BarberMarker é operado por <strong>{e.company}</strong>
                {e.cnpj ? `, CNPJ ${e.cnpj}` : <>, CNPJ <Missing what="CNPJ" env="LEGAL_CNPJ" /></>}
                {e.address ? `, com sede em ${e.address}` : <>, com sede em <Missing what="endereço" env="LEGAL_ADDRESS" /></>}.
              </p>
              <ul>
                <li>
                  <strong>Somos controladores</strong> dos dados da sua conta (cadastro, login, preferências, aceite destes documentos)
                  e dos dados de cobrança da assinatura das barbearias.
                </li>
                <li>
                  <strong>A barbearia é controladora</strong> dos dados dos atendimentos que você agenda com ela (horários, serviços,
                  observações, vendas). Nesses casos o BarberMarker atua como <strong>operador</strong>, tratando os dados em nome da
                  barbearia e segundo as instruções dela.
                </li>
              </ul>
              <p>
                <strong>Encarregado pelo tratamento de dados (DPO):</strong> {e.dpoName ?? <Missing what="nome do encarregado" env="DPO_NAME" />} · {dpo}
              </p>
            </>
          ),
        },
        {
          id: "dados",
          title: "Quais dados tratamos e para quê",
          body: (
            <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Dados</th>
                  <th>Finalidade</th>
                  <th>Base legal (LGPD, art. 7º)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Nome, e-mail, telefone, senha (guardada só como hash)</td>
                  <td>Criar e proteger sua conta, identificar você nos agendamentos, permitir contato da barbearia</td>
                  <td>Execução de contrato (V)</td>
                </tr>
                <tr>
                  <td>Agendamentos, serviços, profissional, observações que você escreve, histórico de status</td>
                  <td>Marcar, lembrar, remarcar e cancelar atendimentos</td>
                  <td>Execução de contrato (V)</td>
                </tr>
                <tr>
                  <td>Vendas e pagamentos registrados pela barbearia</td>
                  <td>Gestão financeira e obrigações fiscais da barbearia</td>
                  <td>Obrigação legal (II) e legítimo interesse da barbearia (IX)</td>
                </tr>
                <tr>
                  <td>Endereço IP, navegador e data/hora de acesso</td>
                  <td>Segurança da conta, prevenção a fraudes e guarda de registros de acesso</td>
                  <td>Obrigação legal — Marco Civil da Internet, art. 15 (II); legítimo interesse (IX)</td>
                </tr>
                <tr>
                  <td>Registro de alterações (auditoria)</td>
                  <td>Rastrear quem alterou o quê, resolver disputas e incidentes</td>
                  <td>Legítimo interesse (IX) e exercício regular de direitos (VI)</td>
                </tr>
                <tr>
                  <td>E-mails e notificações enviados</td>
                  <td>Confirmações, lembretes, segurança da conta</td>
                  <td>Execução de contrato (V)</td>
                </tr>
                <tr>
                  <td>Profissionais: nome de exibição, foto e descrição</td>
                  <td>Mostrar a equipe na página pública da barbearia</td>
                  <td>Execução de contrato (V) com a barbearia</td>
                </tr>
                <tr>
                  <td>Donos: CPF ou CNPJ e e-mail de cobrança</td>
                  <td>Emitir e cobrar as faturas da assinatura</td>
                  <td>Execução de contrato (V) e obrigação legal (II)</td>
                </tr>
                <tr>
                  <td>Aceite dos Termos e desta Política (versão, data, IP)</td>
                  <td>Comprovar o que foi informado e aceito</td>
                  <td>Obrigação legal (II) e exercício regular de direitos (VI)</td>
                </tr>
              </tbody>
            </table>
            </div>
          ),
        },
        {
          id: "nao-fazemos",
          title: "O que não fazemos",
          body: (
            <ul>
              <li>Não vendemos nem alugamos dados pessoais.</li>
              <li>Não usamos cookies de publicidade, rastreamento ou análise de terceiros.</li>
              <li>Não enviamos e-mail de marketing. Os e-mails são de conta, segurança e agendamentos.</li>
              <li>Não tomamos decisões automatizadas que afetem seus direitos.</li>
              <li>Não pedimos dados sensíveis (saúde, religião, biometria etc.). Não escreva esse tipo de informação nas observações.</li>
            </ul>
          ),
        },
        {
          id: "compartilhamento",
          title: "Com quem compartilhamos",
          body: (
            <>
              <ul>
                <li>
                  <strong>Barbearias:</strong> ao agendar, a barbearia escolhida vê seu nome, telefone, e-mail e os dados do atendimento.
                  Outras barbearias não veem seus dados.
                </li>
                <li>
                  <strong>Provedores que trabalham para nós (operadores):</strong> hospedagem da aplicação e do banco de dados; envio de
                  e-mail transacional (Resend, com servidores nos Estados Unidos); cobrança da assinatura das barbearias (Asaas, no
                  Brasil).
                </li>
                <li>
                  <strong>Autoridades:</strong> quando houver obrigação legal ou ordem judicial.
                </li>
              </ul>
              <p>
                <strong>Transferência internacional:</strong> alguns provedores podem processar dados fora do Brasil. Nesses casos,
                exigimos garantias adequadas de proteção, nos termos do art. 33 da LGPD (como cláusulas contratuais).
              </p>
              <p>
                Links de WhatsApp, Google Maps e Google Agenda só abrem esses serviços quando você clica; nada é enviado a eles antes.
              </p>
            </>
          ),
        },
        {
          id: "guarda",
          title: "Por quanto tempo guardamos",
          body: (
            <>
              <ul>
                <li>Dados da conta: enquanto ela existir. Ao excluir a conta, os dados de identificação são apagados ou anonimizados na hora.</li>
                <li>Registros de acesso (IP, navegador, data e hora): {months(RETENTION.sessionsDays)} meses, como exige o Marco Civil da Internet.</li>
                <li>Links de confirmação e de troca de senha: {RETENTION.tokensDays} dias depois de vencerem.</li>
                <li>Registros de e-mails enviados: {months(RETENTION.emailsDays)} meses.</li>
                <li>Notificações: {months(RETENTION.notificationsReadDays)} meses depois de lidas (no máximo {months(RETENTION.notificationsAnyDays)} meses).</li>
                <li>Contas nunca confirmadas e sem nenhum uso: apagadas após {months(RETENTION.unverifiedAccountDays)} meses.</li>
                <li>
                  Agendamentos e vendas: mantidos pela barbearia pelo prazo das obrigações fiscais e contábeis (em regra, 5 anos). Se
                  você excluir a conta, ficam desvinculados do seu nome (anonimizados).
                </li>
                <li>Auditoria e aceites: até 5 anos, para defesa em processos e comprovação perante autoridades.</li>
              </ul>
              <p>A limpeza é automática e roda periodicamente.</p>
            </>
          ),
        },
        {
          id: "direitos",
          title: "Seus direitos e como exercê-los",
          body: (
            <>
              <p>Pela LGPD (art. 18) você pode, a qualquer momento:</p>
              <ul>
                <li>confirmar se tratamos seus dados e <strong>acessá-los</strong>;</li>
                <li><strong>corrigir</strong> dados incompletos, inexatos ou desatualizados;</li>
                <li>pedir <strong>anonimização, bloqueio ou eliminação</strong> de dados desnecessários ou tratados em desconformidade;</li>
                <li>receber seus dados em formato estruturado (<strong>portabilidade</strong>);</li>
                <li><strong>eliminar</strong> os dados tratados com seu consentimento e excluir a conta;</li>
                <li>saber com quem compartilhamos seus dados;</li>
                <li>revogar consentimentos e se opor a tratamentos que considere irregulares;</li>
                <li>peticionar à Autoridade Nacional de Proteção de Dados (ANPD), em gov.br/anpd.</li>
              </ul>
              <p>
                <strong>Faça você mesmo:</strong> em <Link href="/conta">Minha conta</Link> você corrige seus dados, baixa uma cópia
                completa (arquivo JSON) e exclui a conta. Para os demais pedidos, escreva para {dpo}. Respondemos em até 15 dias.
              </p>
              <p>
                Pedidos sobre os dados de um atendimento numa barbearia específica também podem ser feitos diretamente a ela, que é a
                controladora desses dados; nós ajudamos a barbearia a atendê-los.
              </p>
            </>
          ),
        },
        {
          id: "seguranca",
          title: "Como protegemos os dados",
          body: (
            <ul>
              <li>Conexão criptografada (HTTPS) e senhas guardadas apenas como hash forte (bcrypt).</li>
              <li>Sessões com cookie protegido (httpOnly), que podem ser encerradas a qualquer momento.</li>
              <li>Bloqueio após tentativas de senha erradas e limite de tentativas por endereço.</li>
              <li>Cada barbearia só acessa os próprios dados, com permissões por função e registro de auditoria.</li>
              <li>Links de uso único (senha, confirmação) com prazo curto e conteúdo apagado depois do envio.</li>
              <li>
                Em caso de incidente de segurança que possa gerar risco ou dano relevante, comunicaremos os titulares afetados e a ANPD,
                conforme o art. 48 da LGPD.
              </li>
            </ul>
          ),
        },
        {
          id: "cookies",
          title: "Cookies",
          body: (
            <p>
              Usamos apenas cookies e armazenamento <strong>essenciais</strong> ao funcionamento (manter você conectado e lembrar
              preferências de tela). Detalhes em <Link href="/cookies">Política de Cookies</Link>.
            </p>
          ),
        },
        {
          id: "menores",
          title: "Crianças e adolescentes",
          body: (
            <p>
              A conta é destinada a maiores de 18 anos. Agendamentos para crianças e adolescentes (por exemplo, corte infantil) devem ser
              feitos pela conta do pai, da mãe ou do responsável legal, no melhor interesse do menor (art. 14 da LGPD).
            </p>
          ),
        },
        {
          id: "mudancas",
          title: "Mudanças nesta política",
          body: (
            <p>
              Quando esta política mudar de forma relevante, a versão e a data no topo serão atualizadas e pediremos que você leia e aceite
              a nova versão no próximo acesso.
            </p>
          ),
        },
      ]}
    />
  );
}
