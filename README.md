# MTS Control

Painel privado da **MTS ARTS** para clientes, cobranças mensais, cobranças avulsas e documentos PDF. React, TypeScript, Vite, Tailwind, shadcn/ui e Supabase. Valores em centavos/BRL e datas em America/Sao_Paulo.

A navegação agora possui somente **Visão geral, Clientes, Cobranças mensais, Cobranças avulsas, Central de documentos, Notificações e Configurações**. A logo original, autenticação administrativa, MFA, opção Continuar conectado, políticas de isolamento e tabelas anteriores foram preservados.

**Para atualizar o app já em uso:** siga [ATIVAR-COBRANCAS.md](docs/ATIVAR-COBRANCAS.md). O projeto informado é `vajcmakbtknxyawwynfq`; a conexão disponível nesta sessão não tem permissão nele. As migrations, Edge Function e agendamento ainda precisam ser ativados nesse projeto. Não houve alteração em banco remoto nem inclusão de dados fictícios em produção.

## Desenvolvimento

Node.js 22.12 ou superior. No PowerShell, use os executáveis `.cmd` se a política local bloquear scripts `.ps1`.

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
# Preencha VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.
npm.cmd run dev
```

Sem variáveis, o servidor de desenvolvimento permite revisar telas vazias e bloqueia gravações. A versão publicada exige autenticação; sem Supabase configurado, permanece na entrada administrativa. Não existe conta de demonstração ou cadastro público.

## Fluxos

- **Visão geral:** MRR, recebido no mês escolhido, pendente, vencido, mensalidades ativas; filtros e ações de receber/cobrar no próprio registro.
- **Clientes:** nome, WhatsApp e contatos opcionais; perfil com mensalidades, avulsas, documentos e pagamentos.
- **Mensalidades:** categorias e campos condicionais, dia de 1 a 31, primeiro vencimento, competências sem duplicação, pausa e cancelamento. Meses curtos usam seu último dia. Cobranças já emitidas preservam valor/data e pagamentos.
- **Avulsas:** integral, 40/60, Pix parcelado e cronograma personalizado. Cálculo exato em centavos validado no servidor.
- **Pagamentos:** data, forma, valor parcial ou integral e comprovante privado opcional; saldo e recibo atualizados na mesma transação.
- **WhatsApp:** três modelos escolhidos pela data, editáveis antes de abrir `wa.me`; histórico registra abertura, sem afirmar envio ou entrega.
- **Documentos:** orçamento, proposta, contrato, recibo e relatório financeiro; PDF A4 real com logomarca, preview, download, impressão e compartilhamento compatível com o aparelho. Edição e duplicação de documentos comerciais; recibos preservam os pagamentos.
- **Notificações:** central interna, preferências de horários/intervalos, PWA e Web Push com VAPID, fila, deduplicação, validação de cobrança e rotina de servidor a cada 15 minutos. É necessário ativar a infraestrutura descrita no guia.
- **Configurações:** empresa, Pix/beneficiário, logo, WhatsApp, site/Instagram, mensagens, modelos de documentos, condições padrão e segurança da conta.

O login continua em `/login` e `/admin`. Marcado **Continuar conectado**, a sessão usa armazenamento persistente; desmarcado, somente a aba. Sair remove ambos. MFA e recuperação de senha permanecem disponíveis. `/seguranca` redireciona para a segurança em Configurações.

## Banco e segurança

A nova migration é `supabase/migrations/20261211185144_simple_billing.sql`. Não altera os arquivos das migrations anteriores. Aplique somente a atualização pendente no banco existente; não recrie a organização ou o usuário.

As operações financeiras usam RPCs transacionais com autorização, RLS, locks, chaves idempotentes e validação de cliente/organização. Pagamentos não podem ser substituídos por atualização direta do saldo. Comprovantes e logos usam `mts-private`, caminho por organização e URLs assinadas de 60 segundos. Credenciais administrativas e VAPID privadas ficam no backend. PDFs são gerados no aparelho; o service worker não armazena sessões, respostas privadas ou registros financeiros.

Os módulos antigos foram retirados da navegação, mantendo suas tabelas e registros. Contas, propostas, contratos e recibos compatíveis anteriores continuam disponíveis nos novos fluxos.

## Verificação

```powershell
npm.cmd run check
npx.cmd playwright install chromium
npm.cmd run test:e2e
npx.cmd --yes deno check --config supabase/functions/billing-push/deno.json supabase/functions/billing-push/index.ts
npx.cmd --yes deno test --allow-env --config supabase/functions/billing-push/deno.json supabase/functions/billing-push/push_test.ts
```

A suíte usa PostgreSQL real em WebAssembly/PGlite para migrations, isolamento, recorrência, pagamentos e documentos; Playwright desktop/mobile para telas, login, filtros, mensagens, recibos, download A4 e acessibilidade. As fixtures são restritas aos testes. O teste Deno constrói uma requisição Web Push criptografada sem enviá-la a um provedor.

[Revisão visual e screenshots](docs/design/collections-review.md). Os PDFs de validação são gravados em `.qa/pdf`, fora do Git.

A confirmação de entrega Push no aparelho e de execução do cron no Supabase hospedado permanece pendente até a ativação com acesso ao projeto correto.
