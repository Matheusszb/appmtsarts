# Financeiro do MTS Control

O proprietário e o perfil financeiro acompanham pedidos, entradas e gastos por dia. A página segue a [referência visual](finance-concept.png) e o padrão do painel privado. Os exemplos nas imagens são dados fictícios dos testes.

## Revisão visual

Comparei a referência e as capturas do Playwright Chromium com `view_image`. O plugin Browser não estava disponível. A verificação incluiu a [tela em 1536 × 1024](finance-desktop.png), na resolução da referência, a [versão de 390 px](finance-mobile.png), o [formulário](finance-form-mobile.png) e os [anúncios no celular](finance-ads-mobile.png).

| Elemento | Conferência e ajuste |
| --- | --- |
| Navegação | O menu original mantém a marca e ganha Financeiro logo abaixo de Visão geral. O rodapé usa o perfil autenticado. O menu rola em telas baixas. |
| Textos iniciais | Título, descrição, botões, quatro indicadores, abas, busca e cabeçalhos seguem a referência. O mês e os campos de data usam controles nativos e seguem o idioma do navegador. |
| Tipografia e cor | Inter, valores tabulares, fundo grafite e ação principal vermelha. As barras e a confirmação usam o verde do tema. O tamanho do título e os espaços entre indicadores e tabela foram ajustados na revisão. |
| Pagamento | A porcentagem textual acompanha a barra. À direita aparece o valor recebido em reais para evitar repetir o percentual. |
| Tabela e filtros | As ações continuam na última coluna. No celular cada registro agrupa total, saldo, barra e ações. A busca e o filtro de pedidos dividem a mesma linha quando há espaço. |
| Formulário | “Nome do pedido” ocupa a primeira linha inteira e substitui “Cliente” e “Serviço”. Valor e vencimento continuam lado a lado. O formulário de 390 px mostra a prévia e os botões juntos. |
| Dispositivos | O Playwright verificou larguras de 320, 390, 768, 851, 1024, 1200 e 1536 px. O Axe não encontrou violações nos critérios WCAG A/AA testados na listagem e no cadastro. |

## Verificação funcional

O cenário automatizado abre o Financeiro sem clientes cadastrados, rejeita um nome em branco e cria “Logotipo da Ana” por R$ 100 com 60% de entrada. A busca encontra o pedido pelo nome. O teste registra R$ 15,90 em anúncios, rejeita a tentativa de finalizar com apenas R$ 30 e confirma R$ 40. O resultado chega a R$ 84,10. A aba Entradas mantém os dois recebimentos após recarregar. Outro cenário testa busca por cliente, filtro por situação e novo pagamento parcial.

Os testes do navegador usam rede simulada. Os testes de banco executam as migrações em PostgreSQL local via PGlite, incluindo isolamento, repetição de requisições, distribuição entre parcelas e proteção dos pedidos já finalizados.
