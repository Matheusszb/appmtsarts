# Ativar a atualização do MTS Control

Projeto informado pelo proprietário: **vajcmakbtknxyawwynfq**, URL `https://vajcmakbtknxyawwynfq.supabase.co`.

O código e os testes estão prontos. A atualização **não foi aplicada nesse banco**: o conector Supabase desta sessão respondeu sem permissão, e a CLI local não tem login. Não foi criado outro projeto nem alterado nenhum banco remoto.

## 1. Atualizar o banco existente

Abra o SQL Editor **desse projeto**. Esta consulta somente verifica a estrutura:

```sql
select
  to_regclass('public.organization_members') as membros,
  to_regclass('public.subscriptions') as mensalidades,
  to_regclass('public.accounts_receivable') as cobrancas,
  to_regprocedure('private.record_payment(uuid,text,bigint,text,uuid)') as pagamentos,
  to_regprocedure('private.consume_ai_quota()') as segunda_migration;
```

Se todos os campos estiverem preenchidos e as duas migrations anteriores já estiverem instaladas, execute **somente** [20261211185144_simple_billing.sql](../supabase/migrations/20261211185144_simple_billing.sql), completo, de `begin;` a `commit;`. Ela adiciona tabelas/RPCs, amplia o dia fixo para 31 e substitui as rotinas de recorrência e lembretes. Não exclui tabelas, clientes, sites, documentos nem pagamentos anteriores. Execute uma vez; não repita a criação do proprietário.

Se algum campo estiver vazio, confira primeiro quais migrations foram aplicadas. Não rode novamente as migrations iniciais sobre tabelas já existentes. Em um banco realmente novo, a ordem é `foundation`, `security_workflows`, `simple_billing`, e depois `bootstrap-owner.sql` com o UUID Auth correto. O bootstrap não é necessário para uma conta que já está vinculada.

Com a CLI autenticada, é possível usar `supabase link --project-ref vajcmakbtknxyawwynfq` e `supabase migration list` para comparar o histórico. Se as migrations iniciais foram aplicadas manualmente no SQL Editor, confira a estrutura antes de reparar o histórico; não execute `db push` às cegas.

Depois, rode [security-audit.sql](../supabase/security-audit.sql). A primeira consulta deve retornar zero tabelas públicas sem RLS.

## 2. Configurar e publicar o site

Mantenha na hospedagem:

```dotenv
VITE_SUPABASE_URL=https://vajcmakbtknxyawwynfq.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=CHAVE_PUBLICA_DO_MESMO_PROJETO
```

Essas duas configurações são públicas. As permissões são protegidas pelo Auth e pelas políticas do banco. Faça um novo deploy depois de alterar variáveis Vite. Nunca coloque `service_role`, chave privada VAPID ou segredo do cron em variáveis `VITE_`.

Preserve o cadastro público e o acesso anônimo desativados no Supabase Auth. Mantenha a Site URL e os redirects de recuperação/convite no domínio real. `/seguranca` continua funcionando e abre a área de segurança dentro de Configurações. O login administrativo e a opção **Continuar conectado** foram preservados.

## 3. Ativar Web Push

As notificações internas precisam do agendamento. O envio Push também precisa da Edge Function e das chaves VAPID. A geração de PDF e a cobrança por links do WhatsApp não dependem dessa etapa.

No terminal local, gere as chaves com seu e-mail de contato:

```powershell
node scripts/generate-push-secrets.mjs mailto:seu-email@dominio.com
```

O script cria `.secrets/billing-push.env`, ignorado pelo Git. Não compartilhe esse arquivo. Ele contém `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` e `MTS_CRON_SECRET`. Não sobrescreve chaves existentes: mantenha o mesmo par VAPID para os aparelhos já inscritos.

Autentique a CLI na conta com acesso ao projeto e publique:

```powershell
npx.cmd supabase login
npx.cmd supabase secrets set --env-file .secrets/billing-push.env --project-ref vajcmakbtknxyawwynfq
npx.cmd supabase secrets set ALLOWED_ORIGIN=https://SEU-DOMINIO --project-ref vajcmakbtknxyawwynfq
npx.cmd supabase functions deploy billing-push --project-ref vajcmakbtknxyawwynfq --no-verify-jwt
```

`ALLOWED_ORIGIN` deve conter a origem exata do app, sem barra final. A função valida o JWT com `auth.getUser`, o vínculo de administrador/financeiro e o nível MFA no banco. O dispatcher aceita exclusivamente o segredo próprio do cron; a chave administrativa nunca vai ao navegador. A configuração `verify_jwt: false` está em `supabase/config.jsonc`, porque a validação é feita dentro da função, inclusive com as chaves públicas atuais.

No **Supabase Vault**, crie:

| Nome | Valor |
| --- | --- |
| `mts_project_url` | `https://vajcmakbtknxyawwynfq.supabase.co` |
| `mts_cron_secret` | O mesmo `MTS_CRON_SECRET` do arquivo local |

Em seguida, execute [supabase/schedules.sql](../supabase/schedules.sql) no SQL Editor. Ele cria a rotina a cada 15 minutos e substitui somente o antigo job `mts-control-daily`. Horário e intervalos são avaliados em **America/Sao_Paulo**. Os lembretes saem na primeira verificação a partir do horário escolhido.

No app, entre em **Notificações**, ative o aparelho, marque o envio Push, salve as preferências e clique em **Testar notificação**. O teste confirma a aceitação pelo provedor; confira também a entrega real no aparelho. No iPhone, instale pela opção **Adicionar à Tela de Início** do Safari e abra o app instalado antes de solicitar permissão. [Orientação oficial do WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## 4. Conferir a ativação

```sql
select jobname, schedule, active
from cron.job where jobname='mts-control-billing';

select status, return_message, start_time
from cron.job_run_details order by start_time desc limit 10;

select status, count(*)
from notification_deliveries group by status;
```

Confirme uma cobrança de teste identificada como tal, confira os lembretes e registre seu pagamento. As execuções seguintes não devem criar novas notificações dessa cobrança. Pause outra mensalidade para verificar a interrupção dos lembretes. Essas verificações ainda precisam ser realizadas no projeto e no aparelho reais; os testes locais não substituem essa confirmação.

## Regras do sistema

- Mensalidades geram uma conta por competência. O primeiro vencimento é respeitado; depois usa-se o dia fixo ou o último dia do mês. A sincronização emite até o mês seguinte e recupera competências desde o primeiro vencimento. Informe a primeira data que realmente deve ser cobrada.
- Editar o preço da mensalidade afeta novas emissões. Contas já emitidas e pagamentos anteriores não são sobrescritos. Pausar interrompe novas emissões e lembretes; cancelar também cancela contas futuras ainda sem pagamento.
- Avulsas aceitam integral, 40/60, Pix parcelado e parcelas personalizadas. A soma é validada no servidor em centavos.
- Pagamentos parciais geram um recibo por confirmação. A data informada é preservada no pagamento, no caixa e no recibo. Recibos preservam os dados do pagamento e não têm edição financeira.
- Comprovantes e logomarcas ficam no bucket privado `mts-private`. O PDF é gerado no aparelho; os dados do documento ficam no banco, permitindo gerar novamente. Os PDFs não são enviados a um serviço externo de conversão.
- O histórico do WhatsApp registra **conversa aberta**, sem confirmar envio ou entrega da mensagem.
- Push usa uma fila por cobrança/dia/aparelho, revalida pagamento e pausa antes do envio, desativa inscrições expiradas e limita tentativas. A tag também evita alertas repetidos no aparelho durante uma repetição de transporte.
- Os antigos módulos continuam no banco, fora da navegação. Propostas, contratos e recibos anteriores também aparecem na Central de documentos; as contas a receber anteriores aparecem nas cobranças avulsas quando não pertencem a mensalidades.

## Custo e disponibilidade

O desenho usa PDF local, links oficiais `wa.me` e Web Push, sem API paga de WhatsApp. O cron gera cerca de **2.880 chamadas da Edge Function por mês de 30 dias**, mais cadastros e testes de aparelhos. Na consulta de 11/12/2026, o Free do Supabase inclui 500 mil invocações, 500 MB de banco e 1 GB de arquivos; projetos gratuitos podem ser pausados após uma semana de inatividade. Um projeto pausado interrompe as rotinas. Confira consumo e plano no painel. [Limites oficiais](https://supabase.com/pricing).

Referência da infraestrutura: [agendamento com Cron, pg_net e Vault](https://supabase.com/docs/guides/functions/schedule-functions).
