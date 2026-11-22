# ADR 004 da coleta de eventos com Google Analytics

20 de novembro de 2026

## Contexto

O Compra Simples quer entender o que as pessoas fazem em **Lista**, **Comprar** e **Revisar**. Isso inclui cada adição, edição e remoção de item, quais valores foram informados, o que foi comprado e quanto custou. O conjunto de dados precisa ajudar a decidir quais melhorias e algoritmos vale a pena testar. Nesta etapa, a medição deve caber no Google Analytics padrão, sem provisionar infraestrutura adicional para coletar ou consultar dados. [ADR 001 da stack](https://github.com/ImGabreuw/compra-simples/blob/b0952c2a9c50eb3a90cb3de89b155cd2aa7ddd29/docs/adr/001-project-tech-stack.md) · [ADR 002 da interface](https://github.com/ImGabreuw/compra-simples/blob/b0952c2a9c50eb3a90cb3de89b155cd2aa7ddd29/docs/adr/002-project-web-tech-stack.md) · [ADR 003 das jornadas](https://github.com/ImGabreuw/compra-simples/blob/b0952c2a9c50eb3a90cb3de89b155cd2aa7ddd29/docs/adr/003-shopping-list-journeys.md)

## Decisão

Usar **GA4 padrão com `gtag.js` direto na PWA** como único serviço externo de medição. Os relatórios e as Explorações do GA4 atendem às análises desta etapa. A compra e seu histórico detalhado ficam no IndexedDB. O desenho dispensa API de ingestão, PostgreSQL, fila gerenciada, worker de exportação e BigQuery. [Google Analytics](https://marketingplatform.google.com/about/analytics/) · [Eventos na Google tag](https://developers.google.com/analytics/devguides/collection/ga4/events)

### Registro local e eventos no GA4

Registrar cada alteração confirmada pelo use case. Uma edição guarda os valores anteriores e novos. Uma remoção guarda o último estado do item. Uma quantidade omitida começa em `1` com origem `default`. Se a pessoa digitar `1`, a origem passa a `entered`. Um preço ausente é `null`. `0` é um preço informado. Os valores monetários são inteiros em centavos e têm moeda associada.

| Ação | Registro no IndexedDB | Envio ao GA4 |
|---|---|---|
| Adicionar, editar ou remover item | Nome digitado, identificador do item, preço de referência e quantidade, com a origem dos valores. Edições mantêm o antes e o depois. | `list_item_added`, `list_item_updated` ou `list_item_removed`, com etapa, campo alterado, preço e quantidade quando aplicáveis, presença do preço e origem dos valores. Enviar os valores antes e depois na edição. |
| Marcar, desmarcar ou revisar um item | Estado da marcação, quantidade comprada, preço registrado e origem. Manter a distinção entre preço de referência confirmado e preço digitado em **Revisar**. | `shopping_item_marked`, `shopping_item_unmarked` ou `review_item_updated`, com etapa, origem e valores relevantes à ação. |
| Concluir compra | `purchase_completed` guarda uma cópia da lista inteira. Inclui nomes, unidades, preços planejados e registrados, subtotais, total e a indicação de compra de cada item. | `shopping_list_completed` com total, contagem de itens comprados e contagem dos que ficaram por comprar. Enviar um `shopping_item_reviewed` por item, com a indicação de compra e os valores aplicáveis. |
| Resolver localização no check | Resultado, horário, coordenadas e precisão associados ao check. | `item_check_location_resolved` com o resultado e, quando disponível, uma faixa de precisão. |
| Navegar ou usar o histórico | A interface identifica a etapa, a ação e o resultado. | Eventos como `shopping_stage_viewed`, `review_blocker_shown`, `shopping_action_failed`, `saved_list_opened`, `list_archived`, `list_restored` e `list_duplicated`. |

O evento local `purchase_completed` é a cópia íntegra da compra. No GA4, o resumo e os eventos por item servem a relatórios agregados. O relatório pode receber somente parte das linhas de uma compra. Usar `shopping_list_completed` para medir conclusões e `shopping_item_reviewed` para analisar itens, mantendo essas contagens separadas.

Usar um catálogo versionado dos nomes e parâmetros. O GA4 padrão aceita até 25 parâmetros por evento. Usar dimensões personalizadas para etapa, origem, campo e resultado. Preço e quantidade entram como métricas quando fizer sentido agregá-los. Registrar as definições antes de iniciar a coleta e verificar a combinação de dimensões e métricas nos relatórios. [Limites de coleta](https://support.google.com/analytics/answer/9267744) · [Dimensões e métricas personalizadas](https://support.google.com/analytics/answer/14240153)

Enviar um `product_key` somente quando houver correspondência a um catálogo controlado com produto, variante e embalagem. O nome digitado permanece no aparelho. Enquanto faltar catálogo, as análises por produto ficam restritas aos itens que puderem ser identificados. Códigos de produto com muitos valores distintos podem cair na categoria `(other)` nos relatórios. Identificadores de lista, texto livre, coordenadas e URLs de compartilhamento ficam fora do payload. O GA4 restringe coordenadas e localização de alta precisão. [Cardinalidade nos relatórios](https://support.google.com/analytics/answer/14240153) · [Restrições de dados no GA4](https://support.google.com/analytics/answer/6366371)

### Localização e qualidade dos preços

Ao marcar um item em **Comprar**, o app grava o check e tenta obter a posição em paralelo. A captura depende do suporte e da permissão do navegador e da posição disponível naquele momento. O resultado fica ligado ao check local com horário e precisão. Desmarcar encerra o vínculo ativo. Marcar novamente inicia outra tentativa. A coordenada representa uma observação, e a associação com um supermercado fica pendente quando a evidência é ambígua. [Especificação da Geolocation API](https://www.w3.org/TR/geolocation/)

Nos relatórios, comparar preços unitários registrados para produtos identificados com a mesma embalagem e unidade de medida. Separar preço informado na revisão de referência confirmada. O preço em branco fica fora da média. O denominador deve incluir os registros com preço válido, inclusive zero quando informado. Um item que ficou por comprar continua no histórico local e nos indicadores de conclusão. Medir disponibilidade exige uma observação própria de busca ou falta. A análise central de rotas e preços por loja fica fora desta etapa, pois exige relacionar compras a lojas e consultar observações detalhadas em conjunto.

### Arquitetura e API interna

Expor um port TypeScript `Analytics` em Application. Presentation recebe o port por injeção de dependência e chama `track` para interações que a própria tela observa. Ações que mudam a lista continuam chamando `ShoppingListActions`. O use case registra o resultado junto da alteração local, para que a mesma ação tenha uma origem de medição.

| Local proposto | Responsabilidade |
|---|---|
| `src/application/analytics.ts` | Define o port `Analytics` e o catálogo tipado de interações. |
| `src/application/shopping-list-actions.ts` | Aplica as regras do Domain e produz os eventos das alterações, com valores anteriores e novos. |
| `src/application/shopping-list-repository.ts` | Define o contrato de gravação da lista e dos eventos locais que pertencem à mudança. |
| `src/infrastructure/indexeddb` | Grava, na mesma transação, a lista, o histórico da mudança e a referência pendente de envio quando houver medição configurada. Também mantém a fila de interações. |
| `src/infrastructure/analytics` | Implementa o port, lê a fila e converte os eventos permitidos em chamadas a `gtag`. Concentra o carregamento da tag e a configuração do GA4. |
| `src/main.tsx` | Instancia o repositório, os use cases e o adapter. Entrega `actions` e `analytics` ao `App`. Quando o ID de medição estiver ausente, injeta um adapter inativo. |

Domain mantém cálculos e validações independentes. Presentation importa o contrato de Application. O Composition root é o ponto em que a interface e os use cases recebem as implementações de Infrastructure.

O exemplo mostra a API de Presentation para dois eventos. Cada novo evento do catálogo declara seus parâmetros. `track` retorna `void`. O adapter trata falhas de enfileiramento e envio para que elas não interrompam a ação da pessoa.

```ts
export type AnalyticsScreen = "list" | "shopping" | "review" | "history" | "receipt"

export type InteractionEvent =
  | {
      name: "shopping_stage_viewed"
      screen: AnalyticsScreen
      previousScreen?: AnalyticsScreen
    }
  | {
      name: "review_blocker_shown"
      reason: "nothing_marked" | "missing_price" | "invalid_details"
    }

export interface Analytics {
  track(event: InteractionEvent): void
}

export function recordReviewOpened(analytics: Analytics, previousScreen: AnalyticsScreen): void {
  analytics.track({ name: "shopping_stage_viewed", screen: "review", previousScreen })
}
```

### Como usar no projeto

| Operação | Onde e quando registrar |
|---|---|
| Abrir **Lista**, **Comprar**, **Revisar**, **Minhas listas** ou um cupom | `App` chama `analytics.track` quando confirma a entrada inicial ou uma troca de tela visível. Uma nova renderização ou mudança de foco dentro da mesma tela preserva o mesmo evento de entrada. |
| Adicionar, editar ou remover um produto | O componente chama a ação existente. O use case gera o evento a partir do estado lido na transação e do resultado validado. Uma mudança na origem de um valor também conta, como informar `1` quando o campo já mostrava `1` por padrão. |
| Marcar ou desmarcar | `setItemChecked` registra a mudança efetiva. Se o item já estava no estado solicitado, a operação mantém o mesmo histórico de marcações. A localização entra em um evento associado ao check. |
| Editar na revisão, arquivar, restaurar ou duplicar | Cada use case registra o resultado que será gravado. Uma pendência exibida em **Revisar** é uma interação de interface e pode ser emitida quando aparece ou muda. |
| Concluir | `complete` grava a lista e `purchase_completed` na mesma transação. O adapter gera um `shopping_list_completed` para a lista e um `shopping_item_reviewed` para cada item a partir dessa cópia, inclusive se o app reabrir depois. |

Manter a operação `ShoppingListRepository.update(listId, mutate)`. O callback síncrono recebe a lista atual e devolve `{ list, events }` para a transação gravar. `create` registra a criação quando insere uma lista, inclusive na duplicação. Reabrir um rascunho existente mantém seu registro de criação. O `event_id` e a revisão ficam no histórico local. Uma ação confirmada aparece para a pessoa após o commit e a fila pode ser processada depois, inclusive após recarregar.

### Padrões de implementação e entrega offline

- Usar nomes estáveis em `snake_case` no GA4 e tipos discriminados no código. O adapter mapeia os campos e inclui `schema_version`. Cada evento tem uma lista de parâmetros permitidos. Campos ausentes são omitidos no envio e têm um indicador quando a ausência for relevante. `0` continua numérico. Campos novos devem ser opcionais para que versões antigas na fila possam ser processadas. Projeções incompatíveis ficam fora do envio e sinalizadas no diagnóstico local. [Parâmetros de eventos](https://developers.google.com/analytics/devguides/collection/ga4/event-parameters)
- Configurar o Measurement ID público em `VITE_GA_MEASUREMENT_ID` antes do build. Carregar `gtag.js` de modo assíncrono, fora da renderização. Definir `send_page_view: false` no app e desativar a medição otimizada no fluxo web do GA4. Medir entradas de tela com `shopping_stage_viewed`. Enviar a URL base do app em `page_location` e deixar `page_referrer` vazio. [API da Google tag](https://developers.google.com/tag-platform/gtagjs/reference) · [Pageviews em aplicações web](https://developers.google.com/analytics/devguides/collection/ga4/views)
- Tentar despachar após gravar uma projeção pendente, quando a tag carregar, quando a rede voltar ou quando o app voltar ao primeiro plano. Aguardar até que a tag esteja disponível e o navegador indique conexão. Coordenar a fila entre abas com uma transação IndexedDB que registra a tentativa antes de chamar a tag. Usar uma chave local por projeção. Na compra concluída, o resumo e cada item têm chaves próprias. O fechamento do navegador entre o registro da tentativa e o envio pode causar perda de telemetria. O `event_callback` representa o processamento do comando. A interface confirma a compra pelo commit local. [Parâmetros da Google tag](https://developers.google.com/tag-platform/gtagjs/reference/parameters)
- Enviar `delay_band`, pois a data no relatório pode refletir o envio e afetar séries de preço. A fila retém até mil entradas ou sete dias. A projeção de uma compra usa uma entrada com a posição do próximo item. O descarte de entradas antigas preserva os registros da compra. A migração do IndexedDB preserva as listas existentes e o app registra eventos a partir do primeiro uso da versão nova.

### Configuração e conferência

Para testar no DebugView, use o Measurement ID de uma propriedade de teste e defina `VITE_GA_DEBUG=true` durante o build. No fluxo web dessa propriedade, desative a medição otimizada. Verifique a emissão e registre as dimensões e métricas que serão usadas nos relatórios. [DebugView](https://support.google.com/analytics/answer/7201382)

| Configuração no GA4 | Parâmetros |
|---|---|
| Dimensões de evento | `stage`, `previous_stage`, `list_status`, `field`, `quantity_source`, `price_source`, `has_price`, `checked`, `reason`, `list_kind`, `result`, `accuracy_band` e `delay_band` |
| Métricas de evento | `quantity`, `unit_price_cents`, `weight_grams`, `portion_price_cents`, `subtotal_cents`, `total_cents`, `bought_count` e `unbought_count` |

Use o nome do evento no filtro ao consultar preços e quantidades. Os mesmos campos representam valores planejados em `list_item_added` e valores registrados na compra em `shopping_item_reviewed`. Os campos com prefixo `before_` preservam o valor anterior nas edições. `shopping_item_reviewed` inclui também os valores planejados com o prefixo `planned_`. Os valores monetários usam centavos. A implementação atual mantém a análise de preços agregada até a introdução de um catálogo para gerar `product_key`.

## Opções consideradas

| Opção | Benefício | Custo ou risco |
|---|---|---|
| **GA4 padrão com `gtag.js`** | Os eventos são definidos no código da PWA e os relatórios ficam no GA4. | Entrega pelo navegador e agregações limitam auditoria, cruzamentos e fidelidade da sequência. |
| **GA4 com Google Tag Manager** | Facilita publicar configurações e gerenciar vários tags. | Adiciona um contêiner e configurações externas para uma aplicação com um único destino. |
| **Coleta própria com exportação para análise** | Permite confirmar recebimento, consultar eventos brutos e cruzar compras, produtos e lojas. | Exige execução, armazenamento e operação adicionais, fora do orçamento de infraestrutura desta etapa. |

## Consequências e verificação

Usar Explorações e relatórios agregados para acompanhar uso, abandono e correções. A configuração de retenção do GA4 padrão pode chegar a 14 meses para as Explorações. Relatórios agregados padrão seguem regras próprias. Exportar relatórios agregados sob demanda quando houver uma análise a preservar por mais tempo. O histórico completo de cada compra continua no dispositivo que a registrou. Uma base central de treino por compra e loja fica para uma decisão posterior. [Retenção no GA4](https://support.google.com/analytics/answer/7667196) · [Relatórios da Data API](https://developers.google.com/analytics/devguides/reporting/data/v1)

Validar inclusão com unidade padrão e explicitamente informada, edição com preço zero, remoção, conclusão com itens que ficaram por comprar e localização indisponível. Conferir a lista completa no IndexedDB e os eventos reduzidos no GA4. Repetir uma compra com perda de conexão, recarga, duas abas e tag bloqueada. Verificar que os checks e a revisão continuam funcionando e que os relatórios mostram separadamente preços omitidos, origens do valor e itens comprados.
