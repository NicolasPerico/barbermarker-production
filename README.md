# BarberMarker — Fases 1 a 10

SaaS multi-tenant de gestão para barbearias. NPEX Digital Solutions.

## Como rodar

```bash
cp .env.example .env            # ajuste DATABASE_URL
npm install
npx prisma migrate dev --name init
# depois da primeira migration, aplique a trava anti-conflito de horários:
psql "$DATABASE_URL" -f prisma/manual/appointment_no_overlap.sql
npm run db:seed                 # catálogo de permissões + administrador da plataforma
npm run dev
npm test
```

## O que a Fase 1 entrega

- Schema Prisma completo de todos os módulos (usuários, barbearias, vínculos, permissões, convites, serviços, agenda, produtos, estoque, vendas, financeiro, notificações, auditoria).
- Cadastro, login, logout, sessões por token com hash no banco, bloqueio por tentativas e limite de taxa.
- Motor de permissões com a precedência da especificação, testado (`src/lib/permissions/resolve.test.ts`).
- `requireTenant(slug, permissão)`: única porta de entrada para telas e ações dentro de uma barbearia.
- Identidade visual, telas de entrar e cadastrar, seletor de barbearias, painel com sidebar responsiva.


## Fase 2 (administração e permissões)

Depois de extrair por cima do projeto, rode o seed de novo (entra a permissão `audit.view`):

```bash
npm run db:seed
npm run typecheck
npm run dev
```

Como testar o fluxo completo:

1. Entre com o admin do seed e abra `/admin` (link "Administração" no painel).
2. Crie uma barbearia informando o e-mail do proprietário. Se a pessoa ainda não tem conta, o sistema mostra um link de convite.
3. Abra o link em outra janela anônima, crie a conta com o mesmo e-mail e aceite. Você cai no painel da barbearia como proprietário.
4. Em Equipe, convide um profissional (escolha um grupo). Aceite o convite em outra conta.
5. Em Equipe, "Gerenciar" o profissional: troque grupos e use Permitir/Negar numa permissão. Confira em Auditoria.

Regras de segurança desta fase:

- Toda consulta de equipe e grupos filtra por `barbershopId`; id de outra empresa devolve 404.
- Ninguém altera o próprio acesso, e proprietários só são alterados pelo admin da plataforma.
- Anti-escalada: quem tem `staff.edit` ou `groups.manage` só concede permissões que ele mesmo tem.
- Permissões e grupos são validados contra o catálogo central; códigos inventados são descartados.
- O aceite de convite é atômico e exige o mesmo e-mail do convite.
- O parâmetro `next` do login e do cadastro só aceita caminhos internos.

Ainda não existe: envio do convite por e-mail (Fase 6) e testes automatizados das ações (as funções puras já têm teste).


## Fase 3 (serviços, expediente e agendamentos)

Não há migration nova. Rode o seed de novo (entra a permissão `schedule.manage`) e confira que a trava de horários
está aplicada, porque é ela que garante no banco que não existe horário duplo:

```bash
npm run db:seed
psql -U postgres -h localhost -d barbermarker_claude -c "\d \"Appointment\"" | findstr appointment_no_overlap
npm run typecheck
npm test
npm run dev
```

Se o `findstr` não mostrar nada, aplique `prisma/manual/appointment_no_overlap.sql` (passo 6 da instalação).

Como testar:

1. Como proprietário, abra a barbearia. A visão geral mostra o que falta configurar.
2. Em Serviços, crie "Corte" (45,00, 30 min) e marque quem faz.
3. Em Expediente, defina a escala da semana (use a segunda faixa para o almoço). Opcional: horário da barbearia e um bloqueio.
4. Com outra conta (cliente), vá em Agendar, escolha a barbearia, o serviço, o profissional e um horário.
5. Volte à conta do proprietário: o atendimento aparece em Agenda. Teste Iniciar, Concluir, Cancelar.
6. Na conta do cliente, em Meus agendamentos, teste cancelar (respeita a antecedência definida no Expediente).

Regras desta fase:

- Horários livres = expediente do profissional ∩ horário da barbearia, menos agendamentos ativos e bloqueios,
  considerando a duração real do serviço. Grade de 30 min, antecedência mínima de 30 min, até 60 dias à frente.
- Na confirmação, a disponibilidade é recalculada dentro de uma transação com trava por profissional
  (`pg_advisory_xact_lock`); a exclusion constraint do banco é a segunda barreira.
- O agendamento guarda preço e duração do momento: mudar o serviço depois não altera o histórico.
- Profissional sem `appointments.manage` vê e altera só os próprios agendamentos; com `schedule.manage`, mexe no
  expediente de todos e no horário da barbearia.
- Mensagens de erro chegam por código, nunca como texto vindo da URL.
- Notificações internas são gravadas (novo agendamento, confirmação, cancelamento); a tela para lê-las entra na Fase 6.

Ainda não existe: visão mensal da agenda, remarcação (hoje é cancelar e marcar de novo), lembretes e e-mails (Fase 6).
Grupos "Gerente" de barbearias criadas antes desta fase não ganham `schedule.manage` sozinhos: marque em Grupos.


## Fase 4 (produtos, estoque e vendas)

Não há migration nova. Rode o seed de novo (entra a permissão `sales.create`):

```bash
npm run db:seed
npm run typecheck
npm test
npm run dev
```

Como testar:

1. Em Produtos e estoque, cadastre "Pomada" (39,90, estoque inicial 5, avisar com 2).
2. Na Agenda, conclua um atendimento e clique em Registrar venda. O corte já vem na venda; adicione a pomada.
3. Como proprietário, deixe "Receber agora" marcado, divida o pagamento (ex.: parte em Pix, parte em dinheiro) e finalize.
   O estoque da pomada cai para 4 e a venda fica Finalizada.
4. Entre como um barbeiro (grupo Barbeiro) e registre uma venda só de produto: ela fica Pendente.
   O proprietário vê o aviso na Visão geral, abre a venda, confere e finaliza.
5. Teste os bloqueios: finalizar a mesma venda em duas abas (a segunda recusa), vender mais pomada do que há em estoque
   (recusa e nada é gravado), estornar uma venda finalizada (o produto volta ao estoque).

Regras desta fase:

- Preços sempre vêm do banco; o navegador só envia o que foi escolhido e a quantidade. O serviço de um atendimento usa o
  preço guardado no agendamento.
- Finalizar é uma transação única: trava a venda (PENDING → COMPLETED só uma vez), baixa cada produto só se houver saldo,
  grava os pagamentos e lança a receita no financeiro (categoria "Vendas"). Se qualquer passo falhar, nada fica gravado.
- Venda pendente não mexe em estoque nem caixa; a quantidade aparece como "em vendas pendentes" no produto.
- Estoque só muda por movimentação (entrada, saída, perda, devolução, ajuste por contagem), com trava da linha do
  produto. O histórico mostra quem fez, quando e por quê. `StockMovement.quantity` é o delta com sinal.
- Quem tem só `sales.create` registra vendas pendentes em nome próprio e só dos próprios atendimentos.
  `sales.finalize` finaliza, escolhe o profissional, dá desconto/acréscimo, cancela e estorna.
- Estoque baixo ou zerado gera notificação interna para os proprietários (uma por produto por dia).

Ainda não existe: fornecedores e compras, transferência entre unidades, leitor de código de barras, devolução de dinheiro
no estorno (é feita fora do sistema). Os grupos padrão de barbearias antigas não ganham `sales.create` sozinhos.


## Fase 5 (financeiro, dashboard e relatórios)

Esta fase tem migration (custo do produto guardado na venda e índices novos) e reaplica a trava de horários:

```bash
npx prisma migrate dev --name fase5_financeiro
psql -U postgres -h localhost -d barbermarker_claude -f prisma/manual/appointment_no_overlap.sql
npm run db:seed
npm run dev
```

A trava de horários antiga usava `tstzrange`, que o PostgreSQL costuma recusar em constraint sobre colunas sem fuso.
O arquivo agora usa `tsrange` e pode ser rodado de novo sem problema. Confira que ela existe:

```bash
psql -U postgres -h localhost -d barbermarker_claude -c "SELECT conname FROM pg_constraint WHERE conname = 'appointment_no_overlap';"
```

Como testar:

1. Abra Financeiro. As categorias padrão são criadas na primeira visita.
2. Lance o aluguel como despesa paga e uma conta de luz para o mês que vem (desmarque "Já foi pago").
3. Em Contas a pagar, registre o pagamento da conta de luz. Ela some da lista e entra no fluxo de caixa.
4. Na Visão geral, confira faturamento de hoje, 7 dias e mês, com a comparação com o período anterior.
5. Em Relatórios, troque o período e filtre por profissional. Baixe uma planilha e use "Imprimir ou salvar PDF".

Conceitos (não são a mesma coisa e a tela não mistura):

- Faturamento: vendas finalizadas, pela data da finalização.
- Recebido / pago (caixa): dinheiro que entrou ou saiu, pela data do pagamento. Inclui outras receitas e despesas.
- Despesas do período: despesas não canceladas com vencimento no período (competência).
- Lucro estimado: faturamento − custo dos produtos no momento da venda − despesas do período. Não considera impostos.

Permissões novas e regras:

- `finance.view` vê financeiro, faturamento e as seções de dinheiro dos relatórios.
- `finance.manage` lança, baixa e cancela lançamentos e cria categorias.
- `reports.view` vê os relatórios de operação: agenda, horários, clientes e estoque.
- Receita que veio de venda só é cancelada pelo estorno da venda, para estoque e caixa não divergirem.
- Planilhas (CSV com ";" para o Excel em português) exigem a mesma permissão da seção, e cada exportação fica na auditoria.
- Agrupamentos por dia e hora são feitos no banco, no fuso da barbearia.

Ainda não existe: edição de lançamento (cancele e lance de novo), recorrência automática de contas, conciliação
bancária, emissão fiscal, comissão automática por profissional. Vendas anteriores a esta fase têm custo zero no lucro estimado.

## Fase 6 (notificações e integrações)

Esta fase tem migration (fila de e-mails, preferência de e-mail do usuário, controle de lembrete). **Pare o `npm run dev`
antes**: no Windows o servidor trava o arquivo do Prisma e o `generate` falha com EPERM.

```bash
npx prisma migrate dev --name fase6_notificacoes
npm run typecheck
npm test
npm run dev
# em outro terminal, para lembretes e novas tentativas de envio:
npm run jobs -- --watch
```

Copie para o `.env` as variáveis novas do `.env.example` (`APP_URL`, `EMAIL_TRANSPORT`, `CRON_SECRET`…).
Em desenvolvimento os e-mails **não são enviados**: aparecem no terminal do `npm run dev`, com o link clicável.

Como testar:

1. Crie uma conta nova. No terminal aparece o e-mail "Confirme seu e-mail"; abra o link e clique em Confirmar.
   Enquanto não confirmar, o painel mostra um aviso com "Reenviar link".
2. Saia, clique em "Esqueci minha senha" e informe o e-mail. Abra o link do terminal, crie a senha nova.
   Você é desconectado de todos os aparelhos e recebe o aviso "Sua senha foi alterada".
3. Em Equipe, convide alguém: o convite chega por e-mail (o link continua na tela, caso não chegue).
4. Agende um horário como cliente: cliente e profissional recebem notificação interna e e-mail.
   Em Meus agendamentos, use "Baixar para o calendário" ou "Google Agenda".
5. Abra Notificações (menu ou topo da tela): contador de não lidas, "Marcar como lida" e a opção de desligar os
   e-mails de agendamento.
6. Na Agenda, o telefone do cliente ganha o link "WhatsApp" com a mensagem pronta.
7. Para ver o lembrete, crie um agendamento para amanhã com uma conta, mude no banco o `createdAt` dele para ontem e rode
   `npm run jobs`.

Como funciona:

- **Outbox transacional**: o e-mail é gravado na mesma transação do evento (convite, agendamento, cancelamento). Se o
  evento falha, nenhum e-mail sai; se o provedor falha, o evento continua valendo e o e-mail tenta de novo.
- Envio logo após a resposta (`after` do Next) e, de reserva, pela tarefa agendada. Várias instâncias podem processar a
  fila juntas (`FOR UPDATE SKIP LOCKED`). Novas tentativas em 1 min, 5 min, 30 min e 2 h; depois disso fica FAILED.
  Erro permanente do provedor (endereço recusado, chave inválida) falha na hora.
- E-mails com link de uso único (senha, confirmação, convite) têm o corpo apagado do banco depois do envio.
- Links dos e-mails usam `APP_URL`, nunca o cabeçalho Host (evita link de redefinição apontando para domínio de terceiros).
  Em produção, sem `APP_URL` a aplicação recusa montar o link.
- Redefinição de senha: resposta igual exista ou não a conta (e no mesmo tempo, o trabalho roda depois da resposta),
  limite por IP e por e-mail, link de 60 min e uso único, todas as sessões revogadas, conta desbloqueada.
- Confirmação de e-mail por botão, não pela simples abertura do link (antivírus de e-mail abrem links sozinhos).
- Lembrete 24 h antes, uma vez só por agendamento (claim em `reminderSentAt`), não enviado para quem marcou com menos de
  3 h de antecedência nem a menos de 1 h do horário.
- Cada aviso tem `dedupeKey`: o mesmo evento nunca vira duas notificações nem dois e-mails.

Produção:

- `EMAIL_TRANSPORT=resend`, `RESEND_API_KEY` e `EMAIL_FROM` com domínio verificado no Resend. Não use `console` em
  produção: os links de senha iriam para o log.
- Agende uma chamada a cada 5 a 15 minutos para `GET /api/cron` com `Authorization: Bearer $CRON_SECRET`.
  Sem `CRON_SECRET` (mínimo 16 caracteres) a rota responde 401.

Ainda não existe: envio por WhatsApp pela API oficial (hoje é o link que abre a conversa), push no navegador, SMS,
tela de administração da fila de e-mails (consulte a tabela `EmailOutbox`), webhooks de entrega e descadastro com um
clique. Avisos de estoque e de vendas continuam só internos.

## Fase 7 (planos, assinaturas e escala)

Esta fase tem migration. Ela cria três planos iniciais e dá **30 dias de teste no plano padrão a toda barbearia que já
existe**, para ninguém perder acesso ao atualizar. Pare o `npm run dev` antes (no Windows ele trava o Prisma):

```bash
npx prisma migrate dev --name fase7_planos
npm run db:seed        # entra a permissão billing.view; os planos já existentes não são sobrescritos
npm run typecheck
npm test
npm run dev
```

Planos iniciais (preços e limites são sugestões; ajuste em `/admin/planos`):

| Plano | Preço/mês | Profissionais | Agendamentos/mês | Produtos | Recursos |
| --- | --- | --- | --- | --- | --- |
| Essencial | R$ 59,90 | 2 | 300 | 50 | estoque |
| Profissional (padrão do teste) | R$ 119,90 | 6 | 1.500 | 500 | estoque, financeiro, relatórios |
| Premium | R$ 219,90 | ilimitado | ilimitado | ilimitado | todos |

Como testar:

1. Como admin, abra Administração → Planos. Edite o Essencial e mude o máximo de profissionais para 1.
2. Em Administração, clique em "Assinatura" de uma barbearia e troque para o Essencial. A tela avisa o que já passou do
   limite (nada é apagado).
3. Como proprietário, abra "Plano e assinatura": plano, situação, uso com barras e a lista de planos. Financeiro e
   Relatórios somem do menu (o Essencial não tem esses recursos) e as URLs diretas dão 404. Tente convidar alguém:
   a mensagem fala do limite. Use "Pedir este plano": o admin recebe notificação e e-mail.
4. Como admin, registre um pagamento de 1 mês: a assinatura fica Ativa e o proprietário recebe o aviso.
5. Cancele a assinatura: a barbearia vira "somente consulta". Telas abrem, mas salvar serviço, produto, venda, equipe ou
   expediente leva para a tela do plano; a barbearia some de Agendar. Reative para voltar.

Regras:

- Situação calculada pelas datas: **teste** (14 dias para barbearias novas) → **ativa** (pago até) → **carência** de
  7 dias depois do vencimento, com aviso → **somente consulta**. Teste vencido sem pagamento vai direto para somente
  consulta. Cancelada = somente consulta.
- Somente consulta bloqueia agendamentos novos pelo app e as ações de equipe, expediente, serviços, produtos, vendas,
  financeiro e grupos. Continuam liberados: ver tudo, exportar, mudar status na Agenda (para atender quem já marcou),
  cliente cancelar o próprio horário e pedir plano. O admin da plataforma não é bloqueado.
- Recursos do plano valem até para o dono: sem "financeiro", `finance.view` e `finance.manage` ficam negados em
  qualquer tela, ação ou exportação (a checagem é no guarda, junto das permissões).
- Limites: profissionais contam vínculos ativos **mais convites pendentes**; checados ao convidar, ao aceitar e ao
  reativar. Agendamentos contam o mês do horário (fuso da barbearia), sem os cancelados. Produtos contam os ativos.
  Convites e produtos usam trava por barbearia; agendamentos usam a trava por profissional já existente, então dois
  profissionais agendando no mesmo instante podem passar o limite mensal em 1 (aceito: o limite de agendamento é comercial).
- Pagamento registrado estende a partir do maior entre hoje, fim do teste e fim já pago: pagar adiantado não perde dias,
  pagar atrasado não cobra o tempo parado. A linha da assinatura é travada (dois registros simultâneos não se sobrepõem).
- Avisos automáticos aos proprietários (notificação + e-mail, pela tarefa agendada): 3 dias antes do fim do teste ou do
  período, na carência e ao entrar em somente consulta. Um de cada por vencimento.
- Tudo de assinatura vai para a auditoria (troca de plano, pagamento, teste estendido, cancelamento, pedido de plano).

Escala:

- **Limitador de tentativas no PostgreSQL** (`RateLimitBucket`): uma instrução atômica por tentativa, vale para todas as
  instâncias. A chave gravada é um hash (não guarda IP nem e-mail). Se o banco falhar, cai para memória.
  `RATE_LIMIT_STORE=memory` força a versão local. Janelas vencidas são apagadas pela tarefa agendada.
- `GET /api/health`: 200 com o banco respondendo, 503 sem ele. Use no balanceador e no monitor.
- Sessão consultada uma vez por requisição; tarefas agendadas e fila de e-mail são seguras com várias instâncias.
- Várias instâncias com PostgreSQL: use um pooler (PgBouncer/Neon/Supabase pooler) e `?connection_limit=` baixo na
  `DATABASE_URL` de cada instância, com `directUrl` para as migrations.

Ainda não existe: cobrança automática (gateway de pagamento como Asaas, Mercado Pago ou Stripe, com boleto/Pix/cartão
recorrente e webhook de confirmação), nota fiscal da assinatura, troca de plano pelo próprio dono sem passar pela
equipe, cupom e plano anual com desconto, e cache distribuído (Redis) para leituras quentes.

## Fase 8 (experiência, página da barbearia e administração)

### Atualizar

Pare o `npm run dev` (ele trava o cliente do Prisma no Windows) e rode:

```bash
npx prisma migrate dev --name fase8_experiencia
npm run db:seed
npm run dev
```

A migration só acrescenta colunas e uma tabela (nada é apagado). Ela cria a permissão `shop.settings`
("Editar a página e os dados da barbearia"): o dono já tem; para um gerente editar a página, marque-a no grupo dele.

### O que mudou

- **Desempenho**
  - `npm run dev` usa o Turbopack, que compila as telas bem mais rápido em desenvolvimento.
  - Cada tela da barbearia faz uma ida ao banco a menos: barbearia e vínculo são buscados juntos.
  - Novo índice para a contagem de notificações.
  - Voltar e avançar entre telas já abertas não vai ao servidor por 30 s.
  - O modo de desenvolvimento é sempre mais lento. Para medir de verdade, use `npm run build && npm start`.
- **Tela de carregamento global**
  - Toda ação que espera o servidor (salvar, confirmar, trocar de tela, buscar) mostra a tela por cima da atual.
  - A tela atual continua visível ao fundo, com o logo e uma tesoura animada no meio.
  - Ações rápidas, de menos de 150 ms, não piscam.
- **Menu lateral**
  - Ícones, seções (Dia a dia, Catálogo, Gestão) e animação ao passar o mouse e na tela atual.
  - Rola quando não cabe: corrige o bug de não chegar nos itens abaixo de Auditoria.
  - Pode ser recolhido só para ícones.
  - No celular abre como gaveta lateral.
- **Sino de notificações**
  - Contador ao lado do sino, que atualiza sozinho a cada minuto.
  - O clique abre um painel no canto da tela, sem sair da página. Tocar numa notificação leva ao lugar certo.
- **Página da barbearia** (menu "Página da barbearia")
  - O dono configura: logo, capa, slogan, "sobre", cor de destaque (8 opções), WhatsApp, telefone, e-mail, Instagram, Facebook, TikTok, endereço, comodidades, galeria (até 12 fotos) e foto e bio de cada profissional.
  - Um medidor mostra quanto da página está completa e o que falta.
  - As fotos são reduzidas no navegador e conferidas pelo conteúdo no servidor (JPG, PNG e WebP).
- **Vitrine pública** (`/barbearias/[slug]`)
  - Capa, selo "Aberto agora"/"Fecha em breve", botões de WhatsApp, Como chegar e Compartilhar.
  - Horário da semana com o dia de hoje destacado.
  - Galeria com visualização em tela cheia, equipe com fotos e comodidades.
  - A página abre sem login (dá para divulgar o link); o login só é pedido na hora de confirmar.
  - O link mostra prévia com capa e descrição no WhatsApp e nas redes.
- **Lista de barbearias**: cartões com capa, logo, cidade, "a partir de R$" e selo de aberto.
- **Agendamento**
  - Trocar o dia (faixa com os próximos 21 dias, ou outra data) já carrega os horários; não existe mais o botão "Ver horários".
  - Os horários aparecem agrupados em Manhã, Tarde e Noite.
  - Tocar num horário só o seleciona: abre um resumo (serviço, profissional, dia, duração, endereço, valor) com campo de observação e o botão **Confirmar agendamento**.
  - Com um profissional só, ele já vem escolhido.
- **Agenda**
  - Cinco visões: Lista, Dia (colunas por profissional, com a linha da hora atual), Semana, Mês e **Kanban**.
  - No Kanban, arraste o cartão entre Pendente, Confirmado, Em atendimento, Concluído e Cancelado. Só os movimentos permitidos são aceitos; também há botões no cartão.
  - A última visão usada fica guardada.
  - WhatsApp e telefone do cliente viraram ícones.
- **Relatórios**: "Horários mais procurados" virou gráfico de linhas com o pico destacado.
- **Administração da plataforma**, com menu próprio:
  - *Visão geral*: receita recorrente (MRR), recebido de assinaturas, barbearias por situação, usuários, agendamentos, valor movimentado, gráficos de cadastros e agendamentos por dia, testes acabando e barbearias bloqueadas.
  - *Barbearias*: tabela com busca e filtro por situação da assinatura.
  - *Usuários*: todos os cadastrados, com busca e filtros (equipe, clientes, admins, não verificados, bloqueados).
  - *Detalhe do usuário*: vínculos, sessões (navegador, IP), agendamentos, e-mails e ações na auditoria.
  - Ferramentas de suporte no usuário: encerrar sessões, desbloquear login, reenviar verificação e tornar ou remover administrador.
  - *Auditoria* global com filtros e o antes/depois de cada mudança.
  - *Fila de e-mails* com o erro de cada falha e botão de reenviar.
  - *Sistema*: latência e tamanho do banco, conexões, maiores tabelas, migrations aplicadas, memória e configuração (sem mostrar segredos).

### Testar

1. **Página da barbearia**
   1. Entre como dono e abra "Página da barbearia".
   2. Envie logo, capa e algumas fotos, preencha o resto, escolha uma cor e salve.
   3. Clique em "Ver página".
2. **Agendamento**
   1. Em outra janela anônima, abra o link da página sem login.
   2. Escolha serviço e dia: os horários mudam na hora.
   3. Toque num horário: aparece o resumo. "Entrar para confirmar" leva ao login e volta com tudo escolhido.
3. **Agenda**: troque entre as visões. No Kanban, arraste um agendamento de Confirmado para Em atendimento.
4. **Sino**: com um agendamento novo, o contador aparece em até 1 minuto. Abra o painel e clique na notificação.
5. **Administração**: como administrador, abra `/admin` e percorra Usuários, Auditoria, Fila de e-mails e Sistema.

### Regras e limites

- As imagens ficam no próprio PostgreSQL (até 1,5 MB cada, normalmente 100–400 KB), servidas com cache de um ano por `/api/midia/[id]`. Isso basta para começar.
- Com muitas barbearias, o próximo passo é mover as imagens para um armazenamento de objetos (S3, R2 ou Supabase Storage) com CDN. Só a rota de mídia muda.
- O painel de notificações usa `/api/notificacoes`. A marcação como lida só aceita chamadas da própria origem.

## Fase 9 (cobrança automática da assinatura com Asaas)

Nesta fase o gateway cobra **só a assinatura das barbearias**. O pagamento do serviço pelo cliente final fica para depois.

### Atualizar

Pare o `npm run dev` e rode:

```bash
npx prisma migrate dev --name fase9_gateway
npm run dev
```

A migration só acrescenta colunas e tabelas. Assinaturas existentes continuam como estão, com cobrança manual, até o dono ativar a automática.

### Testar sem conta no Asaas (modo de teste)

1. Ponha `PAYMENT_GATEWAY="fake"` no `.env` e reinicie.
2. Como dono, abra **Plano e assinatura**, escolha o plano, informe CPF/CNPJ e e-mail e clique em **Ativar e gerar a fatura**.
3. A fatura aparece em "Faturas em aberto". Use **Simular pagamento (teste)**: o período é estendido, o pagamento vai para o histórico e a fatura do mês seguinte é criada.
4. Teste **Mudar para…** (troca de plano) e **Cancelar assinatura**. O acesso continua até o fim do pago, e "Reativar" não cobra em dobro.

O modo de teste é recusado em produção (`NODE_ENV=production`).

### Ligar o Asaas de verdade

1. **Conta:** crie uma conta em sandbox.asaas.com, que é gratuita e não movimenta dinheiro.
2. **Chave:** em *Integrações → Chaves de API*, gere a chave e coloque no `.env`:

   ```
   PAYMENT_GATEWAY="asaas"
   ASAAS_API_KEY="aact_hmlg_..."
   ASAAS_ENV="sandbox"
   ASAAS_WEBHOOK_TOKEN="(uma senha longa e aleatória, criada por você)"
   ```

   Copie a chave **sem o `$` do começo**: o `.env` trata `$` como variável e estragaria a chave. O app recoloca o `$`.
3. **Webhook:** em *Integrações → Webhooks*, crie um:
   - URL: `https://SEU-DOMINIO/api/webhooks/asaas`. Em desenvolvimento, use um túnel (ngrok ou cloudflared) para o Asaas alcançar o `localhost`.
   - Token de autenticação: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`.
   - Eventos: todos os de **Cobranças** (`PAYMENT_*`).
   - Fila sincronizada ativada e versão da API v3.
4. **Teste no sandbox:** ative a assinatura no app e abra o link **Pagar** da fatura. No painel do sandbox, use *Confirmar pagamento* (Pix/boleto) ou um cartão de teste do Asaas. Em segundos a tela do plano atualiza sozinha.
5. **Produção:** troque para a chave de produção e `ASAAS_ENV="production"`, e cadastre o webhook também na conta de produção.

### Como funciona

- **Ativar:**
  - O dono escolhe o plano e informa CPF/CNPJ (com o dígito verificador conferido) e o e-mail das faturas.
  - O app cria o cliente e uma assinatura mensal no Asaas, com forma de pagamento "a escolher".
  - O cliente paga por **Pix, boleto ou cartão** na página do Asaas; nenhum dado de cartão passa pelo BarberMarker.
  - Na tela também há o **Pix copia e cola com QR Code**.
- **Primeira fatura:**
  - Vence no fim do teste ou do período já pago; se já está vencido, vence hoje.
  - Pagar adiantado nunca perde dias: o período sempre começa no maior entre hoje, o fim do teste e o fim já pago.
- **Pagamento confirmado** (webhook `PAYMENT_RECEIVED` ou `PAYMENT_CONFIRMED`):
  - A fatura vira paga, o período é estendido em 1 mês e a assinatura fica ativa.
  - Os donos recebem notificação e e-mail.
  - Antes de liberar o acesso, o app **confere o pagamento direto na API do Asaas**: um webhook forjado não basta.
- **Segurança e repetição dos avisos:**
  - Webhook sem o token correto é recusado (401).
  - Cada evento é gravado uma vez só (tabela `PaymentEvent`): avisos repetidos são ignorados.
  - Um mesmo pagamento nunca estende o período duas vezes.
  - Se o processamento falha, o app responde 500 e o Asaas tenta de novo.
- **Conciliação:** a tarefa agendada (`/api/cron` ou `npm run jobs`) busca no Asaas as faturas das assinaturas com algo pendente, para o caso de um webhook ter se perdido.
- **Fatura vencida:** o dono é avisado. A carência de 7 dias continua valendo; depois, só consulta.
- **Trocar de plano:**
  - Vale na hora para limites e recursos.
  - O novo valor entra na próxima fatura e nas abertas. Não há cobrança proporcional da diferença.
- **Cancelar (pelo dono):**
  - A assinatura é removida no Asaas e as faturas em aberto deixam de valer.
  - O acesso segue até o fim do pago, **sem carência**.
  - "Reativar" cria uma assinatura nova com vencimento no fim do período pago.
- **Estorno ou contestação depois de pago:** a fatura fica anulada e os administradores são avisados. O período não é reduzido automaticamente; a equipe decide.
- **Administração:**
  - Em cada barbearia aparecem o cliente e a assinatura no gateway, o documento e o botão **Sincronizar com o Asaas**.
  - Cancelar pela administração também cancela no Asaas.
  - Em **Sistema** aparecem os últimos avisos do webhook (processado, pendente ou erro) e a configuração.
- **Sem gateway configurado** (`PAYMENT_GATEWAY` vazio): tudo funciona como na Fase 7, com pedido de plano e pagamento registrado pelo administrador.

## Fase 10 (LGPD)

> Os textos de Termos, Privacidade e Cookies foram escritos a partir do que o sistema faz de verdade, mas **precisam ser revisados por
> um advogado** antes de publicar. Ajuste prazos, foro e nomes de fornecedores à sua realidade.

### Atualizar

Pare o `npm run dev` e rode:

```bash
npx prisma migrate dev --name fase10_lgpd
npm run dev
```

No `.env`, preencha os dados do controlador (veja `.env.example`): `LEGAL_COMPANY_NAME`, `LEGAL_CNPJ`, `LEGAL_ADDRESS`,
`LEGAL_FORUM_CITY`, `DPO_NAME`, `DPO_EMAIL` e `SUPPORT_EMAIL`.

Enquanto faltar algum, as páginas mostram um aviso amarelo no lugar do dado, e a tela **Admin → Pedidos LGPD** avisa. Nunca publique com esse aviso aparecendo.

### O que entrou

- **Documentos públicos:** `/termos`, `/privacidade` e `/cookies`, com sumário, versão e dados do controlador e do encarregado (DPO).
  - A Política de Privacidade traz os dados tratados, a finalidade e a base legal de cada um, com quem são compartilhados, transferência internacional, prazos de guarda, direitos do titular, segurança, menores e mudanças.
  - Os Termos trazem as regras de uso, a assinatura e o cancelamento, e a cláusula de **controlador × operador** com as barbearias (LGPD art. 5º, 39).
- **Aceite registrado:**
  - O cadastro exige marcar "Li e concordo… e declaro ter 18 anos ou mais".
  - O aceite é gravado com versão, data, IP e navegador (tabela `ConsentRecord`).
  - Ao mudar a versão em `src/lib/legal.ts`, quem já tinha conta vê o pedido de novo aceite no lugar da tela, sem perder a página em que estava.
  - Contas que já existem antes desta fase também passam por esse aceite.
- **Minha conta** (`/conta`, no menu e no ícone de pessoa):
  - Corrigir nome, telefone e e-mail. Trocar o e-mail pede a senha e uma nova confirmação.
  - Trocar a senha e ver onde a conta está aberta, com a opção "Sair de todos os outros aparelhos".
  - **Baixar meus dados:** arquivo JSON com cadastro, agendamentos, compras, acessos, notificações, e-mails, vínculos, dados de cobrança, ações registradas e aceites. Atende acesso e portabilidade.
  - Ver quais barbearias têm seus dados.
  - **Excluir minha conta**, com senha e a palavra "EXCLUIR" (anonimização imediata):
    - Nome, e-mail, telefone, foto e descrição são apagados ou trocados.
    - Horários futuros são cancelados e o profissional é avisado sem citar o nome.
    - Observações escritas pela pessoa somem, e notificações, links e e-mails pendentes são apagados.
    - Atendimentos e vendas continuam com a barbearia, sem o nome, pelas obrigações fiscais.
    - Registros de acesso ficam 6 meses (Marco Civil) e os aceites ficam como prova.
    - Não exclui se a pessoa for a única proprietária de uma barbearia ou a última administradora.
- **Limpeza automática** (junto das tarefas agendadas):
  - Sessões com mais de 6 meses, links vencidos há 30 dias e e-mails com mais de 6 meses.
  - Notificações lidas há 1 ano (qualquer uma, 2 anos) e avisos do gateway com mais de 2 anos.
  - Contas nunca confirmadas e sem nenhum uso em 6 meses.
- **Aviso de cookies:** informativo, porque só existem cookies essenciais (sessão e preferências de tela). Não há rastreamento, publicidade nem fontes externas.
- **Rodapé legal** em todas as telas: Termos, Privacidade, Cookies, Seus dados e o e-mail do encarregado.
- **Admin → Pedidos LGPD:**
  - Quantas contas aceitaram a versão atual, as exclusões e cópias de dados, os documentos em vigor, os prazos de guarda, o botão "Rodar limpeza agora" e o histórico.
  - No detalhe do usuário: **Gerar cópia dos dados** e **Excluir (anonimizar) conta**, para pedidos que chegam pelo e-mail do encarregado.
- **Auditoria sem dados pessoais:** correção de dados registra só quais campos mudaram, não os valores, para a exclusão ser de verdade.
- **Corrigido:** no cadastro, um erro qualquer (como esquecer o aceite) apagava tudo o que a pessoa tinha digitado. Agora os campos ficam preenchidos (menos as senhas).

### Testar

1. **Aceite de conta antiga:** entre com uma conta que já existia. Aparece "Seus dados, suas regras": sem marcar, dá erro; marcando, a tela volta.
2. **Cadastro:** crie uma conta sem marcar o aceite. Aparece o erro e os campos continuam preenchidos.
3. **Exportação:** em **Minha conta → Privacidade**, clique em "Baixar meus dados" e abra o JSON.
4. **Exclusão:**
   1. Com uma conta de teste que tenha um horário futuro, exclua a conta.
   2. Ela volta para o login com o aviso de conta excluída.
   3. Na agenda da barbearia, o horário aparece cancelado.
5. **Admin:** abra `/admin/privacidade`.

### Checklist fora do código (antes de publicar)

- [ ] Advogado revisar Termos, Privacidade e Cookies, e preencher os dados do controlador.
- [ ] Nomear o encarregado (DPO) e criar o e-mail dele. Responder pedidos em até 15 dias.
- [ ] Contrato ou termo de tratamento de dados com os fornecedores: hospedagem, banco, Resend e Asaas. Atualizar a lista de fornecedores na Política se mudar.
- [ ] Registro das operações de tratamento (art. 37) e, se pedido pela ANPD, o Relatório de Impacto (RIPD). A tabela da Política serve de base.
- [ ] Plano de resposta a incidentes: quem decide, como avisar titulares e a ANPD (art. 48), em prazo curto.
- [ ] Em produção: HTTPS obrigatório, backups criptografados, acesso ao banco restrito e o usuário do app sem `UPDATE`/`DELETE` na tabela de auditoria.

## Pendências conhecidas

- CSRF: as Server Actions do Next já verificam origem; revisar ao criar rotas de API próprias.
- Pagamento do serviço pelo cliente final no app (assinatura já é cobrada pelo Asaas desde a Fase 9).
- Nota fiscal da assinatura (o Asaas emite NFS-e; falta ligar).
- Colocar em produção: hospedagem, banco gerenciado, domínio, e-mail com domínio próprio, cron, backups e monitoramento de erros.
- Testes de ponta a ponta das telas.

## Fases

1. Base: autenticação, sessões, permissões, multi-tenant
2. Administração e permissões
3. Serviços, disponibilidade e agendamentos
4. Produtos, estoque e vendas
5. Financeiro, dashboards e relatórios
6. Notificações e integrações
7. Planos, assinaturas e escala
8. Experiência: carregamento, menu, notificações, página da barbearia, agendamento, agenda e administração
9. Cobrança automática da assinatura (Asaas)
10. LGPD: documentos, aceite, direitos do titular e retenção
#   b a r b e r m a r k e r - p r o d u c t i o n  
 #   b a r b e r m a r k e r - p r o d u c t i o n  
 #   b a r b e r m a r k e r - p r o d u c t i o n  
 