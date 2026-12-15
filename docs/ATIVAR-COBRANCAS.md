# Ativar a atualização do MTS Control

Projeto informado pelo proprietário: **vajcmakbtknxyawwynfq**, URL `https://vajcmakbtknxyawwynfq.supabase.co`.

## 1. Atualizar o banco existente

No [SQL Editor do MTS](https://supabase.com/dashboard/project/vajcmakbtknxyawwynfq/sql/new), execute esta consulta de conferência.

```sql
select
  to_regprocedure('private.consume_ai_quota()') is not null as seguranca,
  to_regprocedure('public.can_manage_billing(uuid)') is not null as cobrancas,
  to_regprocedure('public.delete_billing_charge(uuid,text,uuid)') is not null as edicao_exclusao;
```

| Resultado | O que executar no SQL Editor |
| --- | --- |
| `true, true, false` | Execute [20261212200234_manage_charges.sql](../supabase/migrations/20261212200234_manage_charges.sql) completo, uma vez. |
| `true, false, false` | Se a tabela `public.one_off_charges` ainda não existir, execute [20261211185144_simple_billing.sql](../supabase/migrations/20261211185144_simple_billing.sql) e depois [20261212200234_manage_charges.sql](../supabase/migrations/20261212200234_manage_charges.sql). |
| `true, true, true` | As cobranças estão atualizadas. Confira o Financeiro abaixo. |

Execute cada arquivo de `begin;` até `commit;`. Se as tabelas já existirem e a função correspondente estiver ausente, confira a instalação anterior antes de prosseguir. Não repita o cadastro do proprietário. A nova atualização mantém os pagamentos e recibos. A lixeira da cobrança remove aquele lançamento. A lixeira do serviço mensal ou avulso remove o serviço e todos os seus lançamentos das listas.

### Ativar o Financeiro

Quando a consulta anterior retornar três valores `true`, confira se o Financeiro já foi instalado.

```sql
select to_regprocedure('public.finance_entry(uuid,uuid,text,jsonb)') is not null as financeiro;
```

Se retornar `false`, execute [20261214194643_finance_orders.sql](../supabase/migrations/20261214194643_finance_orders.sql) por inteiro, uma vez, no mesmo projeto. Repita a consulta e confirme `true` antes de publicar. Se já retornar `true`, pule a migração.

Com o Financeiro instalado, execute [20261215004407_finance_order_name.sql](../supabase/migrations/20261215004407_finance_order_name.sql) antes de publicar a nova interface. Esta atualização permite identificar um pedido pelo nome sem cadastrar cliente. Para verificar se ela já foi aplicada, confira se a consulta retorna `true`.

```sql
select to_regprocedure('private.billing_write_oneoff(uuid,uuid,jsonb,jsonb,uuid,boolean)') is not null as pedido_por_nome;
```

Os pedidos usam os serviços avulsos e as parcelas existentes. Pagamentos antigos continuam no histórico. Nenhum serviço é finalizado automaticamente. Para um pedido já quitado, use **Financeiro → Pedidos → Finalizar** e informe a data da conclusão. O registro finalizado e suas parcelas ficam protegidos contra edição e exclusão.

Em um banco realmente novo, a ordem é `foundation`, `security_workflows`, `simple_billing`, `manage_charges`, `finance_orders`, `finance_order_name` e depois `bootstrap-owner.sql` com o UUID Auth correto.

Depois, rode [security-audit.sql](../supabase/security-audit.sql). A primeira consulta deve retornar zero tabelas públicas sem RLS.

## 2. Configurar e publicar o site

Mantenha na hospedagem:

```dotenv
VITE_SUPABASE_URL=https://vajcmakbtknxyawwynfq.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=CHAVE_PUBLICA_DO_MESMO_PROJETO
```

Essas duas configurações são públicas. As permissões são protegidas pelo Auth e pelas políticas do banco. Faça um novo deploy depois de alterar variáveis Vite. Nunca coloque `service_role`, chave privada VAPID ou segredo do cron em variáveis `VITE_`.

Depois de publicar o site, confira **Configurações → Mensagens**. Para substituir uma chave ou um texto já personalizado, clique em **Usar modelos com Pix de celular**, confira os dados e salve.

Preserve o cadastro público e o acesso anônimo desativados no Supabase Auth. Mantenha a Site URL e os redirects de recuperação/convite no domínio real. `/seguranca` continua funcionando e abre a área de segurança dentro de Configurações. O login administrativo e a opção **Continuar conectado** foram preservados.

## 3. Ativar Web Push

As notificações internas precisam do agendamento. O envio Push também precisa da Edge Function e das chaves VAPID. A geração de PDF e a cobrança por links do WhatsApp não dependem dessa etapa.

Se aparecer **404 / Requested function was not found**, falta publicar `billing-push`. O SQL sozinho não instala a função. Abra o PowerShell na pasta do app e use uma conta com acesso ao projeto.

```powershell
npx.cmd --yes supabase@3.6.0 login
npx.cmd --yes supabase@3.6.0 secrets list --remote=vajcmakbtknxyawwynfq
```

**Na primeira instalação**, se não houver `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` nem `MTS_CRON_SECRET`, gere as chaves uma vez. Troque o e-mail pelo seu contato real. Se o arquivo local já existir, pule a geração. Se os segredos já estiverem configurados no projeto, mantenha-os e pule este bloco. Em caso de instalação parcial, complete só os segredos ausentes com os valores originais.

```powershell
node scripts/generate-push-secrets.mjs mailto:seu-email@dominio.com
npx.cmd --yes supabase@3.6.0 secrets set --env-file .secrets/billing-push.env --remote=vajcmakbtknxyawwynfq
```

**Publique a função**. O endereço padrão do app é `https://control.mtsarts.com.br`. Se o navegador mostrar outro domínio, configure `ALLOWED_ORIGIN` em **Edge Functions → Secrets** com o endereço real, incluindo `https://`, sem barra final nem caminho. Esse segredo é compartilhado com as outras funções do app.

```powershell
npx.cmd --yes supabase@3.6.0 functions deploy billing-push --remote=vajcmakbtknxyawwynfq --use-api --no-verify-jwt
```

A função valida a sessão com `auth.getUser`, o perfil e a exigência de MFA. A ação de envio agendado exige o segredo do cron. Guarde `.secrets/billing-push.env` em local seguro. Nunca publique esse arquivo, nem copie a chave privada para o frontend.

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
