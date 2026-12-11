# MTS CONTROL

Sistema privado de gestão da **MTS ARTS**, em React, TypeScript, Vite, Tailwind, shadcn/ui, Lucide, Recharts e Supabase. Português brasileiro, valores em BRL e datas em America/Sao_Paulo. A logo original foi preservada em `public/mts-arts.png`.

**Estado da entrega:** versão 0.1 do núcleo operacional. A interface e as operações de banco estão implementadas; o projeto Supabase hospedado será informado posteriormente pelo proprietário. Nenhum projeto remoto existente foi alterado, nenhum dado fictício foi inserido em produção e nenhum serviço externo foi declarado conectado sem verificação. Sem variáveis de ambiente, o app abre um ambiente de preparação com indicadores indisponíveis e impede gravações.

## Rodar localmente

Node.js 22.12 ou superior. No PowerShell, use `npm.cmd` se a política local bloquear `npm.ps1`.

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
# Preencher somente URL e chave pública do projeto escolhido.
npm.cmd run dev
```

Aplicação: http://127.0.0.1:5173. Sem `.env.local`, pode-se revisar a interface sem acesso a dados. Não existe senha de demonstração nem cadastro público.

O uso inicial é pessoal, com o proprietário como administrador. A entrada está em `/login` (também acessível por `/admin`). Na versão publicada, o painel sempre exige login; sem configuração do Supabase, a tela de entrada continua visível e não permite acessar dados. A revisão sem banco fica disponível apenas no servidor de desenvolvimento.

Na entrada, **Continuar conectado** fica marcado por padrão. A escolha é lembrada: marcado, a sessão pode ser recuperada ao reabrir o navegador; desmarcado, fica somente na aba atual. O botão Sair remove a sessão dos dois armazenamentos. A continuidade depende da validade da sessão no Supabase e das configurações do navegador. Não há criação pública de contas; a conta do proprietário deve ser criada e vinculada pelo procedimento abaixo.

```dotenv
VITE_SUPABASE_URL=https://SEU_PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=SUA_CHAVE_PUBLICA
```

Não use service_role, segredo Gemini ou senha do banco com o prefixo `VITE_`. As duas variáveis acima são públicas por definição; a segurança é aplicada no banco por RLS e grants.

## Estrutura

```text
src/components/           Shell, formulários, calendário, checklist e primitives shadcn
src/features/             Dashboard, registros, Auth, arquivos, IA e administração
src/hooks/                Sessão, associação e acesso ao workspace
src/lib/                  Tipos, definições dos módulos, dinheiro, métricas e documentos
supabase/migrations/      Schema, RLS, grants e transações de negócio
supabase/functions/       MTS AI, propostas públicas e convites administrativos
supabase/bootstrap-owner.sql
supabase/schedules.sql
supabase/security-audit.sql
tests/                    Testes de domínio, PostgreSQL e Playwright
docs/design/              Conceito visual, tokens e revisão
docs/security.md          Modelo de acesso, checklist, backup e recuperação
```

Os módulos compartilham um modelo tipado e componentes de busca, filtros, CRUD, lixeira e detalhe. Dados centrais são relacionais, com UUID, organização, cliente, índices e timestamps. Campos específicos complementares ficam em JSONB. Itens de proposta, checklist e registros de tempo têm vínculos com o registro pai. A interface carrega até **1.000 registros por tabela**; relatórios e exports da interface usam esse conjunto. Uma instalação com volume superior deve receber paginação e agregações no servidor antes de tratar os totais como completos.

## Conectar o Supabase

1. Informar o projeto dedicado que será usado e inspecionar suas tabelas. As migrations assumem um schema novo; não aplique indiscriminadamente sobre outro sistema.
2. No SQL Editor, executar em ordem os arquivos de `supabase/migrations/`, ou usar a CLI vinculada ao projeto. A CLI adotada usa `supabase/config.jsonc`; consulte `npx supabase --help` para a versão instalada.
3. Em Auth, desativar cadastro público e login anônimo. Configurar senha mínima, limites de requisição e TOTP. As opções locais já estão no config; o painel hospedado deve ser configurado separadamente.
4. Criar/convidar o proprietário no painel Auth, sem senha fixa no código. Copiar o UUID do usuário.
5. Em `supabase/bootstrap-owner.sql`, substituir o UUID zerado pelo UUID real e executar. Isso cria MTS ARTS, o vínculo de administrador, perfil e configuração inicial. O script recusa repetir o vínculo.
6. Obter URL e chave pública, preencher `.env.local` e reiniciar o Vite.
7. Configurar Site URL e callbacks exatos de recuperação/convite: `http://127.0.0.1:5173/seguranca` no desenvolvimento e `https://control.mtsarts.com.br/seguranca` na produção. Configurar SMTP e testar envio real.
8. Executar `supabase/security-audit.sql` e os advisors do provedor. Testar login, MFA, CRUD, RLS entre duas organizações, pagamento e Storage no ambiente hospedado.

O bucket `mts-private` é criado pelas migrations, com limite de 20 MB e tipos permitidos. As políticas autorizam somente membros da organização cujo UUID está na primeira pasta do objeto. As URLs assinadas expiram em 60 segundos.

## Fluxos implementados

| Área                   | Comportamento disponível                                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identidade e navegação | Logo original, modo claro/escuro persistido, sidebar retrátil, drawer mobile, busca global `Ctrl/Cmd K`, toasts, skeletons, estados vazios e foco visível                                         |
| Autenticação           | E-mail/senha, recuperação, sessão persistente ou por aba, saída, alteração de senha, TOTP e bloqueio AAL2 no banco quando habilitado                                                              |
| Clientes               | Cadastro, contatos, endereço, origem, tags, observações, detalhe, resumo de projetos/assinaturas/pagamentos, WhatsApp e lixeira recuperável                                                       |
| CRM                    | Oportunidades com valor, probabilidade e próximo contato; lista/Kanban; conversão idempotente de lead em cliente                                                                                  |
| Serviços               | Catálogo editável; instalação idempotente dos 39 serviços do briefing, com preço inicial a definir pelo proprietário                                                                              |
| Orçamentos             | Cliente, serviço principal e itens adicionais, quantidades, desconto, entrada, mensalidade futura, validade, status, cálculo do total no servidor, duplicação e exportação por impressão/PDF      |
| Conversão comercial    | Proposta aprovada gera um projeto, entrada e conclusão; mensalidade futura quando configurada. Repetir a conversão retorna o projeto existente                                                    |
| Propostas públicas     | Endpoint e página por token aleatório, expiração de sete dias, revogação e aprovação transacional; aguardam publicação da Edge Function                                                           |
| Projetos               | Dados de produção, briefing, prioridade, prazo, responsável, lista/Kanban/calendário, drag and drop com alternativa por select, checklist e registros de tempo                                    |
| Agenda e tarefas       | Cadastro, filtros, status, prioridades e calendário diário/semanal/mensal. Recorrência de tarefas é armazenada como preferência; a expansão automática dessas tarefas ainda não está implementada |
| Financeiro             | Receber/pagar/despesas, pagamentos parciais, saldo devedor, baixas por Pix/cartões/dinheiro/boleto/transferência, livro de caixa e recibo na mesma transação                                      |
| Parcelas e 40/60       | Divisão exata em centavos, percentuais alteráveis; projetos avulsos também geram entrada/conclusão. Cobranças sem baixa podem virar de 2 a 36 parcelas mensais                                    |
| Mensalidades           | Assinaturas mensais com vencimento de 1 a 28, status, reajuste por edição e geração idempotente por competência; execução manual e rotina SQL agendável                                           |
| Contratos e recibos    | Corpo de contrato editável, dados do cliente/empresa e impressão para PDF; recibos gerados nas baixas, consultáveis no banco e pagamentos imprimíveis                                             |
| Digital                | Sites, domínios, provedores, repositórios, manutenção, checklist manual SEO/GEO, perfis Google e campanhas com mídia separada da gestão                                                           |
| Arquivos               | Upload e download privado, busca, vínculo por cliente/categoria e caminhos únicos; envios de mesmo nome preservam os anteriores como registros separados                                          |
| IA                     | Interface MTS AI e Edge Function Gemini, consulta por perfil, contexto limitado, rate limit e ausência de ferramentas de escrita                                                                  |
| Administração          | Empresa, Pix, modelo de cobrança, entrada padrão, export JSON, logs, usuários, convites e alteração protegida de perfil                                                                           |
| Relatórios             | Caixa recebido/pago, lucro, saldo, contas em aberto, MRR/ARR, clientes/projetos, gráfico de caixa, período mensal ou personalizado, CSV e impressão/PDF                                           |
| Automações             | Regras de lembretes, rotina SQL para faturas mensais, atrasos e notificações; dias positivos antes do vencimento, zero no dia e negativos depois                                                  |
| PWA                    | Manifest e Service Worker instalável, suporte de recepção push; não armazena dados privados em cache                                                                                              |

Valores previstos não entram no caixa. Baixas são append-only, usam trava de linha e idempotência. Não há DELETE de registros comerciais pelo cliente: a lixeira usa exclusão lógica. Assinaturas canceladas/suspensas não geram novas competências. Dados de demonstração existem somente nos testes isolados.

## Rotina diária

Depois de aplicar as migrations, executar `supabase/schedules.sql` no projeto escolhido. A rotina usa pg_cron às 11h UTC (08h em Brasília), gera cobranças mensais e alertas internos. Reexecutar não duplica a mesma competência nem os mesmos alertas. Verificar a execução em `cron.job_run_details`.

As regras em Automações configuram lembretes de cobrança, projeto, domínio e follow-up. Exemplos: 3, 0, -1, -3 e -7 dias. Elas geram notificações internas; não enviam WhatsApp ou notificações Web Push automaticamente.

## Edge Functions e integrações

As funções validam o JWT e o vínculo no próprio código. `verify_jwt=false` no config permite o formato de chave atual e o acesso por token à proposta pública; não dispensa a validação manual dos endpoints privados. CORS é restrito a `ALLOWED_ORIGIN` e respostas usam `no-store`.

Publique `mts-ai`, `proposal-share` e `manage-users` no projeto correto e defina os secrets **no backend**:

| Secret           | Uso                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| `ALLOWED_ORIGIN` | URL exata do frontend, sem barra final                                                         |
| `GEMINI_API_KEY` | Chave da conta Gemini, usada apenas em `mts-ai`                                                |
| `GEMINI_MODEL`   | Identificador de um modelo disponível e habilitado na conta; não há modelo presumido no código |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são fornecidos pelo ambiente das Edge Functions. Não devem ser enviados ao frontend nem ao repositório. Para desenvolvimento de Functions, usar arquivos locais ignorados pelo Git.

O MTS AI transmite ao Gemini o prompt e dados das tabelas autorizadas, limitados aos 200 registros mais recentes por tabela. A resposta explicita o limite. Configure o provedor e suas condições de tratamento de dados antes de usar informações reais. O assistente não grava finanças, exclui registros ou envia mensagens.

WhatsApp manual abre `wa.me` com mensagem preenchida ou copia o texto. Isso não envia automaticamente. API oficial WhatsApp, Google Calendar, Meta Ads, Google Ads, assinatura eletrônica e monitoramento de uptime não estão conectados. Nenhuma dessas integrações é simulada.

## Verificações

```powershell
npm.cmd run lint
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Testes de domínio validam centavos, 40/60, soma das parcelas, caixa versus previsão e CSV. Testes PostgreSQL usam PGlite em memória, migrations reais e schemas mínimos Auth/Storage de teste. Cobrem RLS, grants, papéis, MFA, baixas, idempotência, limites, proposta com itens, duplicação, rotina diária, aprovação por token e preservação do último administrador.

Playwright verifica desktop e mobile: navegação, tema, busca, retenção dos dados em formulário com falha de conexão, cálculo 40/60, Kanban e ausência de overflow. Axe verifica dashboard e formulário. A inspeção visual foi feita com screenshots reais no Playwright porque o navegador integrado estava indisponível. Consulte `docs/design/review.md`.

As Functions passaram pela verificação de tipos com Deno. **Isso não substitui testes do Supabase Auth, SMTP, Storage, Functions e Gemini hospedados.** Essa validação depende da conexão posterior do projeto. Não há certificação de auditoria externa.

## Deploy Vercel e domínio

1. Criar um repositório privado no GitHub e enviar o código sem `.env.local`, dumps, arquivos pessoais ou credenciais. Nenhum repositório remoto foi criado nesta entrega.
2. Importar na Vercel como Vite: `npm run build`, saída `dist`, Node compatível.
3. Cadastrar apenas as duas variáveis públicas do frontend e fazer deploy.
4. Adicionar `control.mtsarts.com.br` em Project Settings → Domains. No DNS da MTS ARTS, criar o registro de `control` com o alvo **exato mostrado pela Vercel**. Não alterar o domínio principal.
5. Aguardar validação DNS/HTTPS. Ajustar Site URL/callbacks no Supabase e `ALLOWED_ORIGIN` nas Functions.
6. Conferir autenticação, recuperação, convites, acesso direto a rotas, PDF, Storage e propostas públicas na URL final.

`vercel.json` contém rewrites de SPA e headers de CSP, proteção de frames, MIME e referer. O sistema privado usa `noindex/nofollow`, robots bloqueado e URL canônica. Não publica sitemap de dados internos nem promete posicionamento SEO/GEO.

## Custos e limites

Consulta às fontes oficiais em **11/12/2026**. Valores em USD, sem conversão presumida, impostos ou garantia de permanência das condições.

| Serviço       | Referência de custo / limites                                                                                                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Supabase Free | US$ 0/mês, até 2 projetos ativos, banco 500 MB, Storage 1 GB, egress 5 GB e 50 mil usuários mensais; pausa após uma semana de inatividade. Confirmar elegibilidade da organização. [Fonte](https://supabase.com/pricing)                                                 |
| Supabase Pro  | A partir de US$ 25/mês; projetos/compute adicionais e excedentes podem gerar cobrança. Inclui backup diário com sete dias de retenção na oferta consultada. [Fonte](https://supabase.com/pricing)                                                                        |
| Vercel        | Hobby US$ 0 e Pro US$ 20/mês na página consultada. Verificar condições de uso, recursos e adequação ao uso empresarial antes de escolher; não presumir gratuidade comercial. [Preços](https://vercel.com/pricing), [limites Hobby](https://vercel.com/docs/plans/hobby)  |
| Gemini        | Franquia e cobrança variam por modelo, tier e elegibilidade. O plano gratuito pode usar conteúdo para melhorar produtos; o pago informa tratamento diferente. Conferir termos antes de enviar dados empresariais. [Fonte](https://ai.google.dev/gemini-api/docs/pricing) |
| Extras        | SMTP, domínio, WhatsApp oficial, assinatura, uptime e Web Push podem ter custos próprios; não foram contratados ou ativados                                                                                                                                              |

## Limitações e continuidade do briefing

O briefing descreve um ERP extenso. Esta versão entrega os fluxos principais acima, mas ainda **não equivale à totalidade de todas as seis fases em produção**. Além da ativação remota, permanecem para expansão:

- Estorno financeiro auditado, conciliação bancária e regras de multa/juros/desconto em cobrança.
- Periodicidades de assinatura além da mensal, vencimentos 29–31 com regras de fim de mês, fidelidade/multa executáveis e projeções avançadas.
- Relatórios específicos por serviço, churn, origem, conversão, tempo médio e séries de crescimento; barras automáticas de metas e agregações paginadas para carteiras maiores.
- Templates contratuais completos com variáveis/cláusulas, assinatura por provedor e download PDF direto por biblioteca; nesta versão o PDF é salvo pelo diálogo de impressão.
- Pastas visuais, restauração/versionamento de Storage, anexos diretamente na baixa e upload da logo de cada cliente; a biblioteca privada já permite guardar materiais e comprovantes.
- Expansão automática de tarefas recorrentes, sincronização Google Calendar, Web Push completo com VAPID/envio e WhatsApp oficial opcional.
- Monitoramento de uptime com proteção SSRF, métricas automáticas de plataformas digitais e configuração visual de tema/logo por organização.

Detalhes de segurança e recuperação estão em [docs/security.md](docs/security.md). A próxima ativação exige o ID/URL do projeto Supabase escolhido pelo proprietário, sem enviar senhas ou chaves administrativas em chat.
