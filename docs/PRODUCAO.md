# Colocando o BarberMarker em produção

Toda a configuração fica em **variáveis de ambiente**. Nenhuma chave vai no código nem no Git.

- **Na sua máquina:** arquivo `.env` na raiz (já está no `.gitignore`). Use o `.env.example` como modelo.
- **No servidor:** no painel da hospedagem, em *Environment Variables* (Vercel, Railway, Render…) ou num `.env` no
  servidor (VPS). Depois de mudar uma variável, faça um novo deploy ou reinicie o app.

## 1. Variáveis obrigatórias

| Variável | O que colocar em produção |
| --- | --- |
| `DATABASE_URL` | URL do PostgreSQL gerenciado (Neon, Supabase, RDS, Railway…). Use SSL: `...?sslmode=require` |
| `APP_URL` | Endereço público com HTTPS, sem barra no final. Ex.: `https://app.barbermarker.com.br`. Os links dos e-mails usam ele |
| `SESSION_COOKIE_NAME` | Pode manter `bm_session` |
| `SESSION_TTL_DAYS` | Dias que o login dura. Ex.: `14` |
| `CRON_SECRET` | Senha longa e aleatória (mínimo 16 caracteres). Protege `/api/cron` |
| `RATE_LIMIT_STORE` | `db` (funciona com várias instâncias) |

Para gerar senhas aleatórias:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## 2. E-mail (Resend)

Hoje o projeto só fala com o [Resend](https://resend.com). Em dev os e-mails aparecem no terminal (`console`).

1. Crie a conta no Resend e, em **Domains**, adicione seu domínio (ex.: `barbermarker.com.br`).
2. Cadastre no DNS do domínio (Registro.br, Cloudflare…) os registros SPF, DKIM e MX que o Resend mostrar. Espere
   ficar **Verified**.
3. Em **API Keys**, crie uma chave com permissão *Sending access*.
4. Configure:

   ```
   EMAIL_TRANSPORT="resend"
   RESEND_API_KEY="re_..."
   EMAIL_FROM="BarberMarker <nao-responda@barbermarker.com.br>"
   ```

   O endereço de `EMAIL_FROM` precisa ser do domínio verificado.

Nunca deixe `EMAIL_TRANSPORT="console"` em produção: links de senha e convite iriam para o log.

## 3. Pagamento da assinatura (Asaas)

O gateway cobra a assinatura das barbearias (planos). O pagamento do corte continua sendo feito na barbearia.

1. Teste primeiro no **sandbox** (sandbox.asaas.com) com `ASAAS_ENV="sandbox"` e uma chave `aact_hmlg_...`.
2. Para produção, na conta real do Asaas (com a conta aprovada): *Integrações → Chaves de API* → gerar chave.
3. Configure:

   ```
   PAYMENT_GATEWAY="asaas"
   ASAAS_API_KEY="aact_prod_..."      # SEM o "$" do começo; o app recoloca
   ASAAS_ENV="production"
   ASAAS_WEBHOOK_TOKEN="..."          # senha aleatória de 32+ caracteres, criada por você
   ```

4. Na conta de produção, *Integrações → Webhooks*:
   - URL: `https://SEU-DOMINIO/api/webhooks/asaas`
   - Token de autenticação: o mesmo valor de `ASAAS_WEBHOOK_TOKEN`
   - Eventos: todos de **Cobranças** (`PAYMENT_*`), fila sincronizada ativada, API v3.

Sem `PAYMENT_GATEWAY` a cobrança fica manual (o admin marca como paga). `fake` é só para teste local e é recusado em
produção.

## 4. Dados legais (LGPD)

Aparecem nos Termos e na Política de Privacidade. Preencha antes de abrir para o público:

```
LEGAL_COMPANY_NAME="NPEX Digital Solutions"
LEGAL_CNPJ="00.000.000/0001-00"
LEGAL_ADDRESS="Rua ..., Cidade - UF"
LEGAL_FORUM_CITY="Curitiba/PR"
DPO_NAME="Nome do encarregado"
DPO_EMAIL="privacidade@barbermarker.com.br"
SUPPORT_EMAIL="suporte@barbermarker.com.br"
```

## 5. Tarefas agendadas (lembretes, reenvio de e-mails, conciliação do Asaas)

Chame a cada 5 a 15 minutos:

```
GET https://SEU-DOMINIO/api/cron
Authorization: Bearer <valor do CRON_SECRET>
```

- **Vercel:** use Vercel Cron (`vercel.json`) ou um serviço externo como cron-job.org com o cabeçalho acima.
- **VPS:** `crontab` com `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://SEU-DOMINIO/api/cron`,
  ou deixe rodando `npm run jobs -- --watch`.

## 6. Banco de dados

Na primeira publicação (e a cada versão com migration nova):

```bash
npx prisma migrate deploy
psql "$DATABASE_URL" -f prisma/manual/appointment_no_overlap.sql   # trava contra horário duplo (rode uma vez)
npm run db:seed                                                    # permissões e admin da plataforma
```

No seed de produção defina `SEED_ADMIN_EMAIL` e uma `SEED_ADMIN_PASSWORD` forte e troque a senha depois do primeiro
login. Use `migrate deploy` (nunca `migrate dev`) em produção.

## 7. Build e execução

```bash
npm ci
npm run build
npm start
```

## Checklist antes de abrir

- [ ] HTTPS ativo e `APP_URL` com `https://`
- [ ] Domínio verificado no Resend e um e-mail de teste recebido (crie uma conta e confirme o e-mail)
- [ ] Webhook do Asaas de produção cadastrado e uma cobrança de teste conciliada
- [ ] `/api/cron` respondendo 200 com o token e 401 sem
- [ ] `/api/health` respondendo
- [ ] Backups automáticos do banco ligados
- [ ] Dados legais preenchidos e revisados por advogado (veja a Fase 10 do README)
