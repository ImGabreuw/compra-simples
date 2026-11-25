# ADR 003 das jornadas da lista de compras

20 de novembro de 2026

## Contexto

O Compra Simples atende a duas necessidades da mesma pessoa. No supermercado, ela precisa lembrar o que comprar e marcar o que colocou no carrinho. Depois, precisa saber quanto gastou por produto e no total. O app deve permitir o uso com sinal ruim e exigir pouco preenchimento no corredor.

O estágio 1 trabalha com uma compra por lista e produtos contados por unidade. A hipótese é que uma lista fácil de marcar e uma revisão curta bastam para ajudar a pessoa a lembrar dos itens e consultar seus gastos. Este registro consolida o comportamento integrado à branch `master` na PR #4. [Plano do estágio 1](https://github.com/ImGabreuw/compra-simples/blob/50b573eaba4ae979065c908cc7715f59250ccc1e/docs/plans/001-stage-1-implementation.md) · [PR #4](https://github.com/ImGabreuw/compra-simples/pull/4)

## Decisão

Manter **Lista**, **Comprar** e **Revisar** como telas da mesma compra. Cada uma concentra as ações úteis naquele momento.

| Tela | Estado persistido | O que a pessoa faz | Racional |
|---|---|---|---|
| **Lista** | `planning` ou `shopping` | Adiciona produtos, escolhe unidades ou kg e informa, se quiser, o preço de referência por unidade ou o total para o peso. Pode excluir itens no planejamento e ao voltar à Lista durante a compra, onde também pode adicionar produtos de última hora e ajustar preços e unidades. Ao excluir o último item, volta ao planejamento. | Para itens por unidade, basta informar o nome e a quantidade começa em 1. Itens por peso exigem o peso em kg. O preço é opcional nos dois casos. A estimativa ajuda a planejar o gasto com os preços já informados. |
| **Comprar** | `shopping` | Marca ou desmarca o que colocou no carrinho com um toque no item. Consulta a quantidade ou o peso e, quando disponível, o preço de referência por unidade ou por kg. | O check funciona mesmo com preço pendente. A pessoa compara o preço da prateleira e continua a compra sem abrir um formulário. |
| **Revisar** | `review` | Confere o que levou e pode marcar ou desmarcar itens. Em cada item comprado, ajusta a quantidade e o preço por unidade, ou o peso e o valor pago pela porção. Vê o total da compra atualizar enquanto edita. | A conferência concentra a correção dos dados e pode acontecer no mercado ou depois, com o cupom em mãos. |
| **Compra concluída** | `completed` | Consulta em modo somente leitura os itens comprados, as unidades, os preços unitários, os totais por item e o total da compra. | O registro concluído serve de referência para consulta e para repetir a lista. |

Uma lista com pelo menos um produto pode avançar para **Comprar**. Durante a compra, **Lista** funciona como uma vista de edição e mantém o estado `shopping`. De **Revisar**, é possível voltar a **Comprar** ou **Lista** com as marcações e os ajustes já salvos. A compra retorna ao estado `shopping` e pode ser revisada novamente. Produtos de última hora entram por **Lista** e podem ser marcados em **Comprar**.

### Preços, quantidades e conclusão

- O app mantém quantidade planejada e quantidade comprada em campos próprios. Também guarda o preço de referência e o preço registrado para a compra. Ao marcar um produto, usa os valores planejados como preenchimento inicial quando já existem. Em **Lista**, uma alteração durante a compra atualiza os valores de compra que ainda acompanham o planejado. Correções de checkout que já diferem da referência são preservadas.
- Preços são apresentados em reais e armazenados em centavos inteiros. Um preço vazio fica pendente e zero é um valor informado. Itens avulsos usam contagem inteira e preço por unidade. Itens por peso usam kg na interface e gramas inteiros no armazenamento. O app divide o valor da porção pelo peso em kg e arredonda apenas a exibição do preço por quilo.
- A estimativa soma os valores planejados e a revisão soma os valores pagos dos itens marcados. Para contagem, cada valor é a quantidade multiplicada pelo preço unitário. Para peso, entra o valor da porção. Quando faltam preços, a tela identifica o total como parcial. Itens desmarcados ficam fora do total pago.
- **Concluir compra** abre uma confirmação. Ela avisa se itens desmarcados ficarão fora do cupom e orienta a corrigir os dados quando a conclusão estiver bloqueada. Para confirmar, é preciso ter ao menos um item marcado, com preço e quantidade válidos em todos os marcados. Application aplica as regras do Domain ao salvar a conclusão.

### Minhas listas

Ao abrir o app, a pessoa encontra o rascunho criado mais recentemente, na etapa salva. Se não houver rascunho disponível, o app cria uma lista vazia. É possível abrir os demais rascunhos ou criar outra lista pelo histórico.

| Grupo | O que o card mostra | Ao abrir |
|---|---|---|
| **Rascunhos** | Data de criação, total estimado e a ação **Abrir**. | Retoma a etapa salva com os itens, marcações e ajustes do rascunho. |
| **Concluídas** | Data de conclusão, total registrado e **Abrir**. Registros antigos sem data de conclusão usam a data de criação. | Abre o cupom em modo somente leitura. **Comprar novamente**, abaixo do cupom, cria um rascunho com todos os produtos da lista, suas quantidades planejadas e seus preços de referência, com novas marcações a preencher. |
| **Arquivadas** | Data de criação, total registrado se houver itens marcados ou estimativa nos demais casos, e **Abrir**. | Usa a mesma revisão somente leitura, com **Restaurar** para reativar a lista na etapa em que foi arquivada. |

Para arquivar, abra o rascunho e escolha **Arquivar lista** na barra lateral da engrenagem. A ação retorna a **Minhas listas** e preserva a etapa da compra. O estado de arquivamento é separado do estado da jornada. Abrir uma revisão somente leitura pelo histórico mantém a lista de trabalho disponível. Duplicar cria um novo registro e preserva a compra original.

### Interface e armazenamento

A interface é mobile-first. **Comprar** usa uma linha inteira como área de toque, com a marcação indicada pelo próprio checkbox. **Revisar** e **Minhas listas** usam toda a largura disponível com margens para leitura. O nome e o ícone do app no cabeçalho abrem **Minhas listas**. Nos três grupos, tocar na data, no total ou em **Abrir** abre a lista. A engrenagem abre uma barra lateral à esquerda. Em **Minhas listas**, ela oferece o backup. Com uma lista aberta, oferece o download e, para rascunhos, o arquivamento. Em uma lista somente leitura, a referência de preço aparece quando existe valor informado.

Os registros ficam no IndexedDB do navegador ou da instalação da PWA. Após um primeiro carregamento online e a preparação do cache pelo service worker, a lista pode ser reaberta e usada no mesmo ambiente com a conexão desligada. Os dados pertencem àquele navegador e àquela origem. Limpar os dados do site remove o histórico local.

Presentation cuida dos formulários e da navegação. O Domain define estados, validações e totais. Application coordena as operações e usa o port `ShoppingListRepository` para persistir cada mudança. O cache mantém os arquivos da PWA e o IndexedDB mantém os registros da compra. [ADR 001 da stack e da arquitetura](https://github.com/ImGabreuw/compra-simples/blob/50b573eaba4ae979065c908cc7715f59250ccc1e/docs/adr/001-project-tech-stack.md) · [ADR 002 da interface](https://github.com/ImGabreuw/compra-simples/blob/50b573eaba4ae979065c908cc7715f59250ccc1e/docs/adr/002-project-web-tech-stack.md)

## Alternativas consideradas

| Alternativa | Efeito na jornada |
|---|---|
| Reunir **Lista** e **Comprar** na mesma tela | Economiza uma troca de tela. Campos de edição passam a dividir espaço com a tarefa de marcar produtos no corredor. |
| Usar só **Lista** e **Comprar** | Encurta a jornada de quem só quer lembrar dos itens. A pessoa perde o momento de conferir os gastos e as quantidades antes de salvar a compra. |
| Exigir preço ao marcar um item | Deixa o valor disponível mais cedo. Obriga a digitar no momento da marcação, mesmo quando a pessoa prefere consultar o cupom depois. |
| Adicionar um item extra diretamente em **Revisar** | Poupa a volta para **Lista**. Cria um segundo caminho de inclusão. Com a navegação entre as etapas, a própria **Lista** já atende aos itens de última hora. |

## Consequências e limites

Quem usa só a lista e o check pode deixar a compra como rascunho. Para formar um histórico de gastos, precisa conferir e concluir a compra. O total registrado corresponde à soma dos itens comprados, com base nos valores confirmados pela pessoa. Uma compra real permite observar se ela consegue marcar um item sem preço, alterar uma quantidade e conferir o total com o cupom sem ajuda.

Compras em vários supermercados, registro de desconto sobre o total, conciliação com o valor do caixa, categorias e sugestões por aprendizado, localização, disponibilidade e recomendação de rotas ficam para etapas posteriores. O estágio 1 preserva quantidades e preços planejados e registrados, que podem servir de base quando o histórico evoluir.
