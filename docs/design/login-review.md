# Acesso pessoal — 11/12/2026

A tela de entrada existente foi ajustada para o uso pessoal do proprietário: “Acesso do administrador”, “Entre no seu painel” e “Entrar no painel”. Não foi criada página pública de cadastro. As URLs `/login` e `/admin` abrem a entrada quando não há sessão e retornam ao painel quando há acesso autenticado.

“Continuar conectado” vem marcado por padrão e guarda a preferência. Sessões persistentes usam o armazenamento local; a alternativa usa o armazenamento da aba. A escrita remove cópias antigas do outro armazenamento e a saída remove ambas. A validade continua subordinada ao Supabase e às configurações do navegador; não é uma sessão que ignore expiração ou revogação.

Na build de produção, a entrada também aparece quando o Supabase ainda não foi configurado. O ambiente sem dados permanece disponível apenas no servidor de desenvolvimento para revisão da interface. Isso não altera as permissões reais do banco, não cria usuários e não substitui as migrations e o vínculo do proprietário.

Inspeção visual no Chromium via Playwright, usando o fallback já documentado para indisponibilidade do Browser/IAB. Foram abertos com `view_image` os screenshots [desktop 1440 × 960](login-desktop.png) e [mobile 390 × 844](login-mobile.png). Preservados logo, cores, tipografia, composição e foco visível da tela existente. Sem overflow horizontal. Não houve necessidade de gerar um conceito novo para este ajuste pontual.

29 testes de domínio/banco passaram, incluindo quatro cenários da persistência de sessão. Os 16 cenários Playwright passaram, incluindo entrada sem cadastro público, preferência após recarregar a página, mostrar/ocultar senha e Axe no login. Lint e build passaram. Na build de produção servida por `vite preview`, foram inspecionadas `/`, `/login`, `/admin`, `/clientes` e `/configuracoes`: todas mostraram login sem uma sessão. Não foi realizado login real contra o projeto Supabase hospedado, que ainda depende da configuração do proprietário.
