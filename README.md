# MTS Control

Painel privado da **MTS ARTS** para clientes, cobranças mensais, cobranças avulsas e documentos PDF. React, TypeScript, Vite, Tailwind, shadcn/ui e Supabase. Valores em centavos/BRL e datas em America/Sao_Paulo.

A navegação reúne **Visão geral, Financeiro, Clientes, Cobranças mensais, Cobranças avulsas, Central de documentos, Notificações e Configurações**. A logo original, autenticação administrativa, MFA, opção Continuar conectado, políticas de isolamento e tabelas anteriores foram preservados.

Para atualizar o MTS Control, consulte o [guia do Supabase](docs/ATIVAR-COBRANCAS.md). Depois de `manage_charges`, aplique `finance_orders` e `finance_order_name` antes de publicar a interface atualizada.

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

### Financeiro

[Revisão visual do Financeiro no computador e no celular](docs/design/finance-review.md).

Em **Novo pedido**, digite um nome ou uma descrição curta, como “Logotipo da Ana”, e informe o total e o vencimento do saldo. O pedido fica identificado por esse texto, sem precisar de um cliente cadastrado. A entrada é opcional e pode ser informada em reais ou em porcentagem. Os serviços avulsos aparecem na mesma lista. Em pedidos parcelados, os pagamentos pelo Financeiro cobrem primeiro os vencimentos mais antigos.

- **Pedidos** mostra os serviços em andamento de qualquer mês e os finalizados no mês selecionado. Use **Receber** para pagamentos parciais e **Finalizar** para confirmar a quitação e a entrega. Se o cliente já pagou tudo, basta informar a data de conclusão. A finalização bloqueia edições e exclusões.
- **Entradas** mostra os recebimentos por data, inclusive mensalidades e pagamentos parciais. Cada pagamento entra no caixa uma vez.
- **Anúncios** registra cada aporte por data, plataforma ou campanha, valor e forma de pagamento. O seletor de dias das duas abas de movimentações mostra os totais diários dos registros encontrados.
- **Resultado** soma os pedidos quitados no mês em que foram finalizados e desconta os anúncios daquele mês. Mensalidades e outros custos ficam fora desse cálculo. Por exemplo, uma entrada de R$ 60 em outubro e uma quitação de R$ 40 com entrega em novembro geram R$ 100 em pedidos finalizados em novembro. Com R$ 15 de anúncios em novembro, o resultado fica em R$ 85.

### Demais áreas

- **Visão geral:** lucro recorrente (valor mensal menos custo opcional), recebido no mês escolhido, pendente, vencido, mensalidades ativas; filtros e ações de receber/cobrar no próprio registro.
- **Clientes:** nome, WhatsApp e contatos opcionais; perfil com mensalidades, avulsas, documentos e pagamentos.
- **Mensalidades:** abas Ver e cobrar e Cadastrar mensalidades, categorias e campos condicionais, dia de 1 a 31, primeiro vencimento, competências sem duplicação, pausa e cancelamento. Meses curtos usam seu último dia. Mudanças no serviço valem para novas emissões. Edite o lançamento individual para corrigir uma cobrança já gerada.
- **Avulsas:** integral, 40/60, Pix parcelado e cronograma personalizado. Cálculo exato em centavos validado no servidor.
- **Pagamentos:** data, forma, valor parcial ou integral e comprovante privado opcional; saldo e recibo atualizados na mesma transação.
- **WhatsApp:** três modelos escolhidos pela data, editáveis antes de abrir `wa.me`; histórico registra abertura, sem afirmar envio ou entrega.
- **Documentos:** orçamento, proposta, contrato, recibo e relatório financeiro; PDF A4 real com logomarca, preview, download, impressão e compartilhamento compatível com o aparelho. Edição e duplicação de documentos comerciais; recibos preservam os pagamentos.
- **Notificações:** central interna, preferências de horários/intervalos, PWA e Web Push com VAPID, fila, deduplicação, validação de cobrança e rotina de servidor a cada 15 minutos. É necessário ativar a infraestrutura descrita no guia.
- **Configurações:** empresa, Pix/beneficiário, logo, WhatsApp, site/Instagram, mensagens, modelos de documentos, condições padrão e segurança da conta.

O login continua em `/login` e `/admin`. Marcado **Continuar conectado**, a sessão usa armazenamento persistente; desmarcado, somente a aba. Sair remove ambos. MFA e recuperação de senha permanecem disponíveis. `/seguranca` redireciona para a segurança em Configurações.

## Banco e segurança

Para pedidos sem cliente, aplique [finance_order_name](supabase/migrations/20261215004407_finance_order_name.sql) após [finance_orders](supabase/migrations/20261214194643_finance_orders.sql). Aplique somente as atualizações pendentes no banco existente. Preserve a organização e o usuário.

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
