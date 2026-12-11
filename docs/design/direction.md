# MTS CONTROL — direção visual

Público: proprietário e equipe de uma agência criativa brasileira. Objetivo: visualizar caixa e produção e executar o fluxo cliente → proposta → projeto → recebimento, sem recadastrar informações.

Referência: dashboard-concept.png, gerada com a ferramenta integrada Image Gen, categoria ui-mockup. Prompt: dashboard completo de ERP brasileiro, dados zerados, sidebar grafite, vermelho da marca, quatro indicadores, fluxo de caixa, ações rápidas, projetos e vencimentos. A logo fornecida é a única marca usada na aplicação.

Tokens: canvas #101113, sidebar #151618, painel #191a1d, borda #2b2c30, texto #f4f4f5, secundário #a6a6ad, ação #ed393e. Verde para recebimentos. Modo claro branco e cinza neutro. Inter variável local, escala 11/12/13/14/16/20/28/32. Valores tabulares.

Layout: sidebar 232px; barra superior 64px; margem 28px; gaps 16/24; painéis raio 12px. Quatro indicadores, faixa de orientação, duas colunas 2:1 no gráfico/ações e 1.2:1 em projetos/vencimentos. Mobile: drawer, uma coluna e indicadores em duas colunas, tabelas com rolagem interna.

Componentes: botão vermelho, botão contornado neutro, tabela, badge semântico, modal Radix/shadcn, estados vazios e skeletons shadcn, toasts Sonner, Lucide 16–20px stroke 1.7. Transições curtas respeitando prefers-reduced-motion.

Texto: “Sua operação, em perspectiva.”; “Tudo o que importa para a MTS ARTS, em um só lugar.”; abas “Visão geral”, “Financeiro”, “Produção”; indicadores “Faturamento do mês”, “Lucro líquido”, “A receber”, “Receita recorrente”; painéis “Fluxo de caixa”, “Ações rápidas”, “Projetos em andamento”, “Próximos vencimentos”.

Desvios necessários: marca original completa; aviso de falta de configuração do Supabase e valores indisponíveis até conexão; menu com todos os módulos pedidos. Logo sem overlay, proporção preservada. Tema claro e formulários derivados deste mesmo sistema.
