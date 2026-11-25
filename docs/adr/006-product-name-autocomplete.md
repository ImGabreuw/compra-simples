# ADR 006 do autocomplete de nomes de produtos

## Contexto

Hoje, o campo **Produto** aceita texto livre. A mesma pessoa pode digitar `Pão francês` numa lista e `pao frances` na seguinte. Reaproveitar nomes do histórico pode poupar digitação e reduzir essas variações. Uma semelhança no texto também pode aproximar produtos diferentes, como `Leite integral 1 L` e `Leite sem lactose 1 L`. O autocomplete precisa funcionar com o mesmo histórico local que o app já usa no supermercado.

## Decisão

Sugerir nomes de itens marcados como comprados em listas concluídas no aparelho e de um catálogo local de produtos comuns. O catálogo inicial permite sugerir antes da primeira compra ou quando a leitura do histórico falhar. Usar somente o campo **Produto** da etapa **Lista**, inclusive quando a pessoa volta à lista para adicionar um item no mercado. Ao escolher uma sugestão, preencher o campo com o nome exibido. O item só é salvo pela ação **Adicionar** ou pelo envio normal do formulário. A pessoa pode editar o nome sugerido ou seguir com o que digitou.

A hipótese é que encontrar um produto já comprado reduz a digitação e aumenta o reaproveitamento do mesmo nome, sem atrapalhar a inclusão de produtos novos. O histórico guarda o nome confirmado para cada item. Os nomes das compras anteriores permanecem como foram registrados.

## Jornada

- A partir de dois caracteres de busca, atualizar até cinco sugestões a cada alteração do texto, inclusive enquanto o teclado compõe uma palavra. A lista abre se houver correspondências enquanto o campo estiver em uso. A digitação livre continua disponível.
- Começar sem opção destacada. Toque ou clique escolhe a sugestão. No teclado, as setas destacam uma opção e **Enter** a preenche. **Enter** sem opção ativa segue o envio normal. **Esc** fecha as sugestões e **Tab** continua pelo formulário. Durante a composição de texto, manter as sugestões visíveis e deixar o teclado concluir a palavra antes de tratar a navegação ou o envio pelo **Enter**.
- Preservar o foco no campo ao selecionar. A pessoa pode corrigir o texto e adicionar o produto como de costume. A sugestão preenche apenas o nome. Preço, quantidade e unidade continuam com os valores do formulário.
- Usar um combobox editável com seleção manual, com rótulo **Produto**, popup `listbox`, estado expandido e indicação da opção ativa para leitor de tela. Reaproveitar `Input` e os estilos atuais. Verificar em telas pequenas se as opções ficam legíveis com o teclado aberto e podem ser tocadas sem enviar o formulário. [WAI-ARIA APG, Combobox Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)

## Nomes, correspondência e ordenação

O campo `ShoppingItem.name` continua sendo o nome exibido no item, no cupom e no backup. A busca e a análise local usam duas funções puras, com objetivos diferentes.

| Função | Regra | Uso |
|---|---|---|
| `productNameKey` | Normalizar para Unicode NFC, aparar e colapsar espaços, e converter para minúsculas com locale `pt-BR`. Preservar acentos, pontuação, números e a ordem dos caracteres restantes. | Agrupar grafias que diferem só em caixa, espaços ou representação Unicode. |
| `productSearchKey` | A partir da mesma base, decompor com NFD e remover marcas diacríticas para a comparação. | Localizar candidatos. Um resultado de busca continua sendo uma escolha da pessoa. |

O índice mantém uma entrada por `productNameKey`. Cada entrada guarda o nome exibido mais recente, o número de compras distintas em que apareceu e a data da última compra. Repetir um produto em duas linhas da mesma lista conta uma vez para a frequência. Usar `completedAt` para a data e `createdAt` quando a compra concluída legada não tiver data de conclusão. Se duas ocorrências tiverem a mesma data, usar o nome em ordem lexicográfica como desempate para escolher a grafia exibida.

Ordenar por correspondência exata, prefixo do nome, prefixos de palavras na mesma ordem e, por último, uma diferença de digitação. Os prefixos podem pular palavras. Por exemplo, `le lac` encontra `Leite sem lactose`. A busca aceita uma letra inserida, removida, trocada ou invertida com a vizinha em uma palavra de pelo menos quatro caracteres. Números de embalagem exigem correspondência exata. Em cada grupo, priorizar frequência e recência do histórico. Desempatar pelo nome com locale `pt-BR` e depois pela chave. Se o catálogo e o histórico tiverem a mesma chave, usar o nome do histórico.

| Caso | Resultado |
|---|---|
| Histórico com `Ovos` e ` OVOS ` | Aparece uma sugestão. A grafia exibida segue a compra mais recente. |
| A pessoa digita `pao` e escolhe `Pão francês` | O campo passa a exibir `Pão francês`. Esse é o nome registrado se ela adicionar o item. |
| `pao frances` e `Pão francês` já existem no histórico | A busca pode encontrar ambos. Os nomes anteriores permanecem separados na análise automática. |
| Histórico com `Leite integral 1 L` e `Leite sem lactose 1 L` | São duas opções. Marca, variante e tamanho continuam escritos no nome quando informados. |
| Histórico com `Arroz 1 kg` e `Arroz 5 kg` | Digitar `aroz 1kg` sugere a embalagem de 1 kg. Escolher a opção preenche apenas o nome. |

## Arquitetura

| Camada | Responsabilidade |
|---|---|
| Domain | Define `productNameKey` e `productSearchKey` em TypeScript, sem dependência de React ou IndexedDB. |
| Application | Expõe `loadProductSuggestions()` nas ações de lista. Reutiliza `ShoppingListRepository.getAll()`, inclui apenas registros `completed` e itens com `checked === true`, combina os nomes com o catálogo local e devolve um índice em memória. Expõe `suggestProductNames(index, query)` como função síncrona de busca. `addItem` continua sendo o único caminho de inclusão no formulário. |
| Infrastructure | Reutiliza o IndexedDB adapter. O índice é descartável. As listas salvas são a fonte tanto para o índice quanto para a reconstrução depois de uma importação. |
| Presentation | Carrega o índice em segundo plano ao entrar na tela **Lista**. O formulário mantém o índice e o estado da interação com o campo. Um toque em **Adicionar** funciona mesmo enquanto o índice carrega. |

Filtrar e agrupar uma vez por carregamento. O evento de digitação consulta apenas o índice em memória. Recarregar ao reabrir o editor, ao receber mudança de revisão do conjunto de dados e ao recuperar o foco depois de sair do app. Reaproveitar a revisão e os pontos de atualização existentes. Descartar respostas de carregamentos anteriores e resultados de um conjunto de dados já substituído. Enquanto a leitura carrega ou se ela falhar, usar as sugestões do catálogo local. Uma compra nova aparece nas sugestões na próxima abertura ou atualização do editor.

`getAll()` lê as listas completas, inclusive as descartadas pelo filtro. Antes da entrega, verificar a entrada no editor e a digitação com histórico vazio, histórico representativo e histórico grande num aparelho móvel. Se a leitura do conjunto completo afetar o formulário, trocar apenas a leitura por uma projeção do repositório com os campos necessários. O ranking, o formulário e a gravação continuam usando os mesmos contratos. [ADR 001 da arquitetura](https://github.com/ImGabreuw/compra-simples/blob/fa1bb5a94c31beeb7a712b412e674e6f4ed41fc6/docs/adr/001-project-tech-stack.md) · [ADR 002 da interface](https://github.com/ImGabreuw/compra-simples/blob/fa1bb5a94c31beeb7a712b412e674e6f4ed41fc6/docs/adr/002-project-web-tech-stack.md)

## Histórico e análise

Para a análise local, partir de `purchase_completed` e dos itens comprados desse snapshot. Calcular `productNameKey` na leitura, inclusive para registros legados. Se a análise comparar preços, separar pelo par de chave de nome e unidade. Para itens em `kg`, calcular o preço por quilo a partir do valor pago pela porção e do peso. Para `un`, usar o preço pago por unidade. Preservar a origem do preço, pois um preço de referência confirmado e um preço digitado na revisão respondem a perguntas diferentes. Compras legadas sem snapshot podem entrar por sua lista concluída. Usar o ID da lista para evitar contagem dupla.

A chave de nome representa um rótulo local. Um nome genérico como `Leite` pode reunir variantes diferentes compradas pelo usuário. Para comparar embalagens ou produtos identificáveis, exigir uma identificação confiável em uma decisão posterior. As sugestões já ajudam a repetir grafias, e a análise histórica continua conseguindo recuperar os nomes originais. Backup e JSON de lista avulsa mantêm o mesmo formato. Após restaurar um backup, o app reconstrói as sugestões a partir das compras restauradas.

Usar o port `Analytics` para uma interação `product_name_submitted` depois de uma inclusão bem-sucedida. Enviar apenas `name_source` (`typed` ou `suggestion`) e `suggestions_available`, que indica se uma opção apareceu em algum momento do preenchimento do item. Se a pessoa alterar o nome depois de escolher a sugestão, usar `typed`. O registro transacional `list_item_added` continua sendo a fonte da inclusão. O GA4 recebe a interação para medir adoção, sujeita a falhas de entrega. Consultas, nomes e chaves locais ficam no aparelho. O campo `product_key` do GA4 continua reservado a um catálogo controlado. [ADR 004 da coleta](004-product-analytics.md) · [ADR 005 do backup](005-data-backup-and-restore.md)

## Opções consideradas

| Opção | Benefício | Custo ou risco |
|---|---|---|
| Catálogo inicial e histórico de compras concluídas, com seleção manual | Funciona sem conexão e fornece sugestões desde a primeira compra. O histórico ganha prioridade entre correspondências equivalentes. | O catálogo inicial cobre produtos comuns. Grafias antigas com diferenças de acento e nomes genéricos ainda exigem cuidado na análise. |
| Usar apenas compras concluídas | Reusa nomes que passaram pela compra e pela revisão. | O usuário precisa concluir uma compra antes de ver sugestões. |
| Usar todos os itens digitados, inclusive rascunhos | Sugestões aparecem mais cedo, inclusive antes da primeira compra concluída. | Rascunhos abandonados, erros e nomes importados ainda sem conferência entram no ranking. |
| Corrigir ou agrupar automaticamente por similaridade | Pode reduzir mais variações sem exigir um toque. | Pode juntar marcas, tipos e embalagens parecidos e distorcer o histórico de preços. |
| Catálogo padrão ou serviço externo | Dá uma identidade controlada aos produtos e pode sugerir desde o primeiro uso. | Exige cobertura, manutenção e uma forma de tratar itens ausentes. Um serviço remoto também compromete a busca com sinal ruim. |
| Renderizar as opções com `datalist` nativo | Menos código para apresentar as sugestões. | Menos controle sobre a apresentação e sobre como a opção selecionada é anunciada em algumas combinações de navegador e leitor de tela. [MDN, datalist](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/datalist) |

O AnyList combina produtos comuns, favoritos e itens recentes durante a digitação. O Meilisearch documenta busca por prefixo e tolerância configurável a erros. O Compra Simples aplica esses padrões ao conjunto local e mantém a confirmação explícita porque a mesma tela recebe quantidade e preço. [AnyList](https://help.anylist.com/articles/feature-overview-adding-items/) · [Meilisearch, prefixos](https://www.meilisearch.com/docs/resources/internals/prefix) · [Meilisearch, tolerância a erros](https://www.meilisearch.com/blog/typo-tolerance)

## Verificação

- Verificar o ranking com caixa, espaços, acentos, repetições na mesma compra, empate de datas e listas legadas. Confirmar que itens desmarcados, rascunhos e embalagens diferentes têm o tratamento definido acima.
- No navegador, testar digitação tecla a tecla durante a composição, catálogo com falha de leitura do histórico, seleção por toque e teclado, edição após a seleção, ausência de sugestões, recarga offline e substituição de backup enquanto uma leitura está em andamento. Conferir que a inclusão preserva os campos de preço, unidade e quantidade.
- Comparar, em teste de uso, a inclusão de um produto recorrente e de um produto novo com e sem sugestões. Observar as teclas ou toques necessários e os casos em que a pessoa escolhe o produto errado ou precisa corrigir o nome. Na telemetria, medir a proporção de `suggestion` entre inclusões em que `suggestions_available` é verdadeiro. Medir a padronização separadamente no histórico local, pela repetição da mesma chave entre compras de produtos que as pessoas identificaram como iguais.
