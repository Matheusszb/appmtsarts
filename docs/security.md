# Segurança e operação

O projeto não contém dados comerciais de exemplo, senha fixa ou chave administrativa no frontend. Não há cadastro público. A configuração remota ainda depende do projeto Supabase que o proprietário vai informar.

## Modelo de acesso

Cada registro pertence a uma organização. Políticas verificam a associação em `organization_members`, o perfil e, quando há TOTP verificado, o nível AAL2. Nunca se usa `user_metadata` para autorizar acesso. Alterações de permissões são verificadas em uma função transacional; o último administrador não pode ser removido. O frontend oculta rotas incompatíveis, mas o isolamento depende das políticas PostgreSQL.

`private.allowed` é SECURITY DEFINER porque consulta membros sem recursão de RLS. As demais funções privilegiadas têm finalidade delimitada, `search_path` vazio, checagem explícita de permissão e EXECUTE revogado de PUBLIC. Os wrappers expostos são SECURITY INVOKER. A rotina de scheduler não é executável por anon/authenticated. A aprovação pública só é executável pelo backend service_role.

Os grants são revogados explicitamente antes de conceder as permissões mínimas: não dependem das configurações automáticas de exposição de tabelas do Supabase. A view de caixa usa `security_invoker=true`.

## Financeiro

Dinheiro é BIGINT em centavos com limite de R$ 100 milhões por registro. Pagamentos bloqueiam a linha da conta, validam organização/saldo/forma de pagamento e usam chave de idempotência. Pagamento, movimentação, recibo e saldo são gravados na mesma transação. Contas com baixa não podem ser excluídas, canceladas ou ter o total alterado. Exclusão e alteração direta do livro de pagamentos são vedadas ao frontend.

Parcelamento cancela a conta sem pagamento e cria parcelas cuja soma é exatamente igual ao total original. A confirmação repetida é idempotente. A conversão de propostas é idempotente e gera projetos e cobranças sem duplicação. O total de propostas com vários itens é calculado novamente no banco.

Estorno contábil e conciliação bancária não estão implementados: não altere ou apague pagamentos por SQL para corrigir o caixa. Acrescente um fluxo de estorno com trilha de auditoria antes de operar esse caso.

## Arquivos e dados pessoais

Bucket privado, acesso por pasta UUID da organização e URL assinada de 60 segundos. Uploads até 20 MB e tipos permitidos no bucket. Arquivos recebem caminhos únicos. Arquivos SVG e outros documentos são baixados em outra origem, sem renderização HTML dentro do app. Não armazene senhas, tokens de clientes ou chaves administrativas nos campos de observação.

Exports CSV neutralizam fórmulas e escapam conteúdo. PDFs usam elementos textuais via `textContent`, sem interpolação de HTML do usuário. Dados exportados devem ser guardados em local privado. Limites de consulta e retenção estão documentados no README. O software oferece controles técnicos, mas não representa certificação LGPD; retenção, base legal e atendimento de titulares dependem da operação da empresa.

## IA e links públicos

Gemini roda em Edge Function, com autenticação, permissões por organização, limite persistente de 30 consultas/hora/usuário e timeout. Envia apenas as tabelas autorizadas, com limite explícito de 200 registros por tabela. A IA não recebe ferramentas de escrita, exclusão ou envio. Dados dos registros são tratados como conteúdo não confiável. Revise política de tratamento do provedor antes de habilitar dados reais.

Links de proposta usam 32 bytes aleatórios e somente SHA-256 é persistido. Expiram em sete dias e podem ser revogados. O payload público contém apenas a proposta comercial, sem CPF/CNPJ, telefone, arquivos ou histórico do cliente. A aprovação comercial não é apresentada como assinatura certificada.

## Checklist antes de produção

- Aplicar migrations no projeto correto após inspecionar o schema; fazer backup se já houver dados.
- Desativar novos cadastros públicos e login anônimo no painel Auth remoto; o arquivo local não altera sozinho a configuração hospedada.
- Criar o proprietário pelo Auth e executar o bootstrap com o UUID correto.
- Configurar URLs de callback exatas, SMTP e rate limits do Auth; testar recuperação e convite.
- Habilitar TOTP no projeto, testar AAL2 e manter um procedimento de recuperação de conta.
- Publicar Edge Functions e configurar secrets somente no backend. Restringir ALLOWED_ORIGIN.
- Conferir advisors, grants e RLS no projeto hospedado com `security-audit.sql`.
- Testar dois usuários de organizações diferentes pela API real, incluindo Storage e RPCs.
- Instalar o agendamento, verificar `cron.job_run_details` e conferir uma competência recorrente.
- Validar CSP, HTTPS, domínio, cookies/sessões e ausência de segredos no build.
- Habilitar backups adequados ao plano e testar a recuperação em outro projeto.

## Backup e recuperação

A exportação JSON da interface inclui somente os registros carregados e autorizados, até 1.000 por área. Não substitui backup completo. Para recuperação operacional use backup PostgreSQL do provedor ou `pg_dump`/Supabase CLI em ambiente seguro; armazene dumps criptografados fora da máquina de produção. Faça backup separado dos objetos do Storage e do inventário de caminhos, pois um dump SQL não contém os binários.

Teste a restauração em projeto separado: schema → dados → associações Auth (com cuidado para UUIDs) → objetos Storage → políticas → configuração das funções. Compare contagens, soma de pagamentos e saldo de contas, e teste login, RLS, download e geração de cobranças. Nunca faça a primeira restauração sobre o único banco de produção.
