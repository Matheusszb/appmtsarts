# Revisão da reestruturação

Público: proprietário da MTS ARTS. Objetivo: cobrar, receber e emitir documentos com poucos passos, principalmente no celular. Proposta: painel financeiro privado, sem módulos comerciais e operacionais no menu.

## Direção visual

Referência gerada antes da implementação: [conceito completo](collections-concept.png). A logomarca desenhada na referência foi substituída pela **imagem original do usuário**, sem redesenho.

| Token | Uso |
| --- | --- |
| `#101113` | Fundo |
| `#151618` | Menu |
| `#191a1d` | Superfícies |
| `#2b2c30` | Bordas |
| `#f4f4f5` / `#a6a6ad` | Texto / apoio |
| `#d82c36` / `#ff7479` | Ação / links |
| Inter Variable | Tipografia, números tabulares nos valores |
| 216–236 px | Menu desktop; drawer no celular |
| 6–10 px | Raios de campos e superfícies |

## Comparação com o conceito

1. Mesmos sete destinos, sem agrupamentos extras, CRM, projetos ou tarefas.
2. Hierarquia preservada: título e ação, quatro números, atalhos e tabela operacional.
3. Paleta grafite/preto/branco/vermelho; superfícies planas, sem gradientes nem gráficos decorativos.
4. Logomarca original preservada. A identidade sugerida pelo gerador não foi usada como arquivo de marca.
5. Quatro métricas compactas; o número de mensalidades ativas aparece junto da receita recorrente, evitando um quinto card.
6. Filtros e busca na mesma área de recebimentos; colunas se transformam em registros legíveis com ações no celular.
7. Em 390 px, métricas e atalhos em duas colunas, formulários em uma, menu fora do caminho e alvos de toque maiores.
8. Após a primeira inspeção: ajustados rodapé, borda e raio de modal, campo do mês, cabeçalho da tabela vazia, tamanho de campo no iPhone, foco e bloqueio do conteúdo ao abrir o menu mobile.

## Texto acima da dobra

| Conceito | Implementação |
| --- | --- |
| Visão geral | Igual |
| Seu financeiro, sem complicação. | Igual |
| Receita recorrente / Recebido no mês / Pendente / Em atraso | Igual |
| Mensalidades ativas | Quantidade real quando conectado; zero de cadastros carregados em ambiente de preparação |
| Nova cobrança | Igual |
| Cobrança mensal / avulsa, Novo cliente, Gerar documento | Igual, sem sinais “+” repetidos no texto |
| Recebimentos e quatro filtros | Igual |
| Seus recebimentos, organizados. | Igual |
| Conectar Supabase | “Como conectar”, porque esse ambiente não possui as variáveis do banco |

## Evidências

- [Desktop, 1536 × 1024](collections-desktop.png).
- [Celular, 390 px](collections-mobile.png).
- [Cadastro mensal no celular](monthly-mobile.png), com rolagem dentro do modal.
- Playwright percorre as sete áreas nas duas larguras e verifica ausência de transbordamento horizontal.
- Auditoria Axe nos formulários e na visão geral, sem violações WCAG A/AA nos cenários testados.
- Testes de tela com rede isolada verificam cadastro/edição, preenchimento do WhatsApp, pagamento parcial, recibo, mensagem editável, filtros e deep link. São fixtures de teste, não dados ou conexão de produção.
- Os cinco tipos de PDF foram gerados, abertos com um leitor PDF e renderizados para inspeção. A4 confirmado; contrato extenso chegou a cinco páginas, sem corte de conteúdo.
- Web Push: criptografia VAPID real testada sem envio externo; validação de endpoints, segredo do cron, deep links e service worker testados. Entrega no aparelho e execução de Cron/Vault dependem da ativação no projeto real.

Os screenshots são do modo de preparação local e não contêm registros reais do proprietário.
