# Revisão visual e funcional — 11/12/2026

Conceito adotado: [dashboard-concept.png](dashboard-concept.png), gerado com a ferramenta integrada Image Gen. Direção e briefing de geração: [direction.md](direction.md). A referência cobre a tela principal inteira; os demais módulos usam o mesmo sistema de navegação, painel, tabela e formulário.

Implementação renderizada no Chromium real via Playwright. O Browser/IAB foi consultado primeiro e informou host de acesso indisponível; não havia browsers ou apps acessíveis no inventário. Esse foi o motivo do fallback. Os screenshots foram capturados com animações desativadas para não congelar transições no meio da troca de viewport/tema.

Evidências finais:

- [Desktop](dashboard-desktop.png), viewport nativo de referência **1536 × 1024**, captura de página completa de 1536 × 1205.
- [Mobile](dashboard-mobile.png), viewport **390 × 844**, captura de página completa de 390 × 1967.
- [Modo claro](settings-light.png), configurações em **1440 × 960**.

O conceito e o screenshot final desktop foram abertos diretamente com `view_image` e comparados. Também foram inspecionados os screenshots mobile e modo claro.

## Comparação

| Ponto inspecionado | Resultado |
| --- | --- |
| Identidade | Vermelho, prata e grafite preservados. A aplicação usa o PNG oficial completo, sem redesenho ou distorção, em vez da interpretação tipográfica do conceito |
| Composição | Sidebar fixa, barra utilitária, título e ações, abas, faixa de orientação, quatro indicadores, caixa/ações rápidas e projetos/vencimentos na mesma sequência |
| Hierarquia | Título dominante, valores tabulares, títulos de painéis e legendas secundárias com Inter local; legibilidade refinada após a primeira captura |
| Paleta | Canvas #101113 e superfícies #191a1d mantidos; vermelho de botão escurecido e texto de links clareado após teste de contraste |
| Containers | Painéis com bordas finas e raio discreto; proporção aproximada 2:1 em caixa/ações e duas regiões no bloco de produção |
| Iconografia | Lucide consistente, stroke 1.7, sem emojis como ícones de estrutura |
| Mobile | Menu em drawer, indicadores em duas colunas e painéis empilhados; ações do cabeçalho permanecem acessíveis, sem overflow |
| Texto acima da dobra | Título, subtítulo, abas e nomes dos indicadores correspondem à referência. As diferenças são aviso de falta de conexão, indicadores “R$ —” e explicação de indisponibilidade; evitam representar dados ausentes como consulta bem-sucedida |

A implementação foi verificada quanto à fidelidade à direção adotada, respeitando os desvios intencionais acima. Não ficaram divergências materiais de layout nas telas inspecionadas. Isso não é uma alegação de igualdade pixel a pixel nem de conclusão de todos os módulos avançados do briefing.

## Correções feitas na revisão

Contraste dos botões/links vermelhos; fundo explícito para ambos os temas; nome acessível da busca no mobile; tamanho de textos; largura das ações no celular; legendas do eixo do gráfico; prevenção de overflow causado por texto sr-only da tabela durante abertura de modal; descarte de referências antigas do servidor Vite após separação do contexto de React.

Foram conferidos desktop 1536px e 1440px, mobile 390px e 375px, e paisagem 844 × 390. `prefers-reduced-motion: reduce` foi confirmado com duração de transição **0s**. Nenhuma dessas larguras apresentou overflow horizontal após as correções. O console final do navegador estava sem erros.

## Fluxos verificados

25 testes de domínio/PostgreSQL passaram. A suíte usa PostgreSQL em memória (PGlite) com as migrations reais e schemas mínimos Auth/Storage para os testes; não é uma validação do projeto hospedado. Abrange 40/60, caixa versus previsão, idempotência, baixa parcial, sobrepagamento, RLS, privilégios explícitos, MFA, proposta composta, parcelamento, catálogo, scheduler, token público e último administrador.

12 cenários Playwright passaram em desktop e mobile. Incluem tema persistido, busca Ctrl/Cmd K, criação com falha de conexão e retenção dos campos, orçamento, navegação das áreas, menu mobile e Kanban. Axe não encontrou violações WCAG A/AA no dashboard e formulário examinados. Depois da última correção, os dois cenários de orçamento foram repetidos com serviço adicional e desconto: R$ 159,90 + R$ 100,00 − R$ 10,00 = R$ 249,90, entrada R$ 99,96 e conclusão R$ 149,94, sem overflow.

O calendário foi navegado de dezembro/2026 para janeiro/2027 no celular. Lint, TypeScript/build e verificação Deno das três Functions passaram. `npm audit --omit=dev` retornou zero vulnerabilidades conhecidas na consulta realizada.

O ciclo completo pela API Supabase hospedada, envio de e-mails, Storage, publicação das Functions e chamada real ao Gemini permanece bloqueado pela configuração posterior do projeto escolhida pelo proprietário. O [README](../../README.md) distingue recursos implementados, configuração externa e expansões ainda pendentes.
