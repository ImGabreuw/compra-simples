# ADR 005 da exportação e importação de dados

20 de novembro de 2026

## Contexto

O Compra Simples guarda listas e histórico no IndexedDB. Quem troca de aparelho precisa levar consigo os dados de compra. Quem tem uma lista no papel também precisa conseguir trazê-la para o app. Nesse segundo caso, uma ferramenta externa como o ChatGPT pode transcrever uma foto e devolver um JSON para importar.

## Decisão

Usar dois formatos JSON UTF-8 versionados. O **backup completo** restaura os dados de compra do aparelho. A **lista avulsa** transporta o planejamento de uma lista e, quando importada, abre um novo rascunho. A mesma estrutura da lista avulsa atende aos arquivos exportados pelo app e aos gerados por uma ferramenta externa. A PWA lê, valida e grava os dois formatos localmente, inclusive offline quando já estiver disponível no aparelho.

| Formato | Conteúdo | Resultado da importação |
|---|---|---|
| `compra-simples-backup` | Todas as listas persistidas, em qualquer etapa, e seus eventos. Preserva IDs, ordem dos itens, datas, revisões, marcações, quantidades e preços planejados e pagos. Inclui itens removidos no histórico, cópias das compras concluídas e observações de localização já capturadas. | **Adicionar dados** preserva os registros atuais e incorpora os compatíveis. **Substituir dados** restaura o conjunto inteiro após confirmação explícita. |
| `compra-simples-list` | Produtos na ordem da lista, quantidade em unidades ou peso em gramas e o preço de referência quando disponível. A exportação pode partir de um rascunho, uma lista concluída ou uma lista arquivada. | **Criar lista** gera novos IDs e abre a tela **Lista**, com os itens desmarcados e os campos de compra vazios. |

A fila do GA4, o cache da PWA, as permissões do navegador e os metadados globais de concorrência pertencem à instalação. O backup restaura os eventos persistidos no histórico local. Os relatórios do GA4 continuam na propriedade que os recebeu. Dados ainda em edição entram na exportação depois de salvos. [ADR 004 da coleta de eventos](https://github.com/ImGabreuw/compra-simples/blob/a193470917cb2d2a705c455d77e434d4311d1ce9/docs/adr/004-product-analytics.md)

## Jornadas

Em **Minhas listas**, oferecer **Importar lista** e manter **Backup dos dados** na barra lateral da engrenagem. Para exportar uma lista, abrir a lista e escolher **Baixar lista** na barra lateral. Nomear os arquivos `compra-simples-backup-AAAA-MM-DD.json` e `compra-simples-lista-AAAA-MM-DD.json`. Ler o discriminador `format` para identificar o conteúdo. Se um backup for escolhido em **Importar lista**, orientar a abrir **Backup dos dados** e manter a confirmação de substituição nesse fluxo.

- **Backup completo.** Mostrar a data do arquivo e as contagens de rascunhos, concluídas e arquivadas. Em **Adicionar dados**, informar o que será acrescentado, quantos registros são idênticos e se há conflitos. Em **Substituir dados**, informar quantas listas atuais serão removidas, oferecer **Exportar dados atuais** e pedir confirmação, inclusive para um backup vazio. Antes do download, explicar que quem tiver o arquivo pode ler os dados, inclusive locais de compra.
- **Lista avulsa.** Aceitar **Selecionar arquivo** ou **Colar JSON**. Mostrar a ordem dos produtos, unidades ou peso, preços de referência e quantidades que serão preenchidas com `1`. Pedir conferência com o papel quando a origem for uma transcrição. Exibir erros com a posição do item e o campo afetado para a pessoa corrigir a entrada. Salvar somente após **Criar lista**. A exportação de lista vazia fica indisponível. Para um item legado sem quantidade planejada, a exportação omite `quantity`.
- Usar os componentes já adotados pelo app, com controles acessíveis por teclado, erros em texto e retorno após o commit. O backup volta para **Minhas listas**. A lista avulsa abre o rascunho criado. [ADR 002 da interface](https://github.com/ImGabreuw/compra-simples/blob/a193470917cb2d2a705c455d77e434d4311d1ce9/docs/adr/002-project-web-tech-stack.md)

## Contrato da lista avulsa

```json
{
  "format": "compra-simples-list",
  "version": 1,
  "items": [
    {
      "name": "Ovos",
      "quantity": 12
    },
    {
      "name": "Arroz",
      "quantity": 1,
      "desiredUnitPriceCents": 2590
    },
    {
      "name": "Tomate"
    },
    {
      "name": "Banana",
      "weightGrams": 750,
      "desiredTotalPriceCents": 750
    }
  ]
}
```

A quantidade omitida vira `1` e tem origem `default`. Uma quantidade explícita, inclusive `1`, tem origem `entered`. O preço omitido ou `null` fica pendente. `0` representa preço informado de R$ 0,00. Nomes repetidos podem representar linhas diferentes e mantêm a ordem do arquivo. Ao exportar, omitir `quantity` para itens com origem `default` e omitir `desiredUnitPriceCents` quando estiver ausente ou nulo. A exportação leva os preços de referência, mesmo quando parte de uma compra concluída. Itens comprados por peso usam `weightGrams` (obrigatório) e `desiredTotalPriceCents` (opcional). Em um item por peso, `quantity` e `desiredUnitPriceCents` são inválidos.

### JSON Schema da lista avulsa v1

Publicar este contrato para copiar pela interface. O schema verifica a estrutura. O importador também valida valores normalizados e o total da lista. [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12/json-schema-validation)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": [
    "format",
    "version",
    "items"
  ],
  "additionalProperties": false,
  "properties": {
    "format": {
      "const": "compra-simples-list"
    },
    "version": {
      "type": "integer",
      "const": 1
    },
    "items": {
      "type": "array",
      "minItems": 1,
      "maxItems": 1000,
      "items": {
        "oneOf": [
          {
            "type": "object",
            "required": [
              "name"
            ],
            "additionalProperties": false,
            "properties": {
              "name": {
                "type": "string",
                "pattern": "\\S"
              },
              "quantity": {
                "type": "integer",
                "minimum": 1,
                "maximum": 9007199254740991
              },
              "desiredUnitPriceCents": {
                "type": [
                  "integer",
                  "null"
                ],
                "minimum": 0,
                "maximum": 9007199254740991
              }
            }
          },
          {
            "type": "object",
            "required": [
              "name",
              "weightGrams"
            ],
            "additionalProperties": false,
            "properties": {
              "name": {
                "type": "string",
                "pattern": "\\S"
              },
              "weightGrams": {
                "type": "integer",
                "minimum": 1,
                "maximum": 9007199254740991
              },
              "desiredTotalPriceCents": {
                "type": [
                  "integer",
                  "null"
                ],
                "minimum": 0,
                "maximum": 9007199254740991
              }
            }
          }
        ]
      }
    }
  }
}
```

### Instrução para transcrever uma foto

> Transcreva a lista da foto na mesma ordem. Responda apenas com JSON válido, sem cercas de código, seguindo o JSON Schema abaixo. Use name para o produto. Para contagem, inclua quantity somente para um número inteiro de unidades e desiredUnitPriceCents somente para o preço por unidade. Se a compra for por peso, use weightGrams (0,750 kg vira 750) e, quando indicado, desiredTotalPriceCents para o preço total desse peso. Preserve no nome o peso que descreve uma embalagem, como "Arroz 5 kg". R$ 25,90 vira 2590. Omita quantidades e preços incertos. Se o nome estiver ilegível, peça confirmação antes de gerar o JSON.

A imagem é processada na ferramenta escolhida pela pessoa. O importador recebe apenas o JSON. Um arquivo válido confirma a estrutura e os valores permitidos. A conferência com a foto confirma se a transcrição corresponde à lista original.

## Contrato do backup

O envelope exige `format: "compra-simples-backup"`, `version: 1`, `exportedAt` em ISO 8601 UTC no formato `YYYY-MM-DDTHH:mm:ss.sssZ`, `shoppingLists` e `shoppingEvents`. Os dois últimos campos são arrays. Ambos podem estar vazios. O arquivo tem versão própria, independente da do IndexedDB. Cada evento preserva seu `schemaVersion`.

```json
{
  "format": "compra-simples-backup",
  "version": 1,
  "exportedAt": "2026-11-20T18:00:00.000Z",
  "shoppingLists": [
    {
      "createdAt": 1795194000000,
      "revision": 0,
      "list": {
        "id": "a8c90a2f-f9cd-4a23-9fa2-8a2251f82bc2",
        "status": "planning",
        "archived": true,
        "items": [
          {
            "id": "89f5f576-1da4-45b6-92fa-02bb10b12d68",
            "name": "Ovos",
            "plannedQuantity": 6,
            "desiredUnitPriceCents": 0,
            "checked": false,
            "purchasedQuantity": null,
            "unitPriceCents": null
          }
        ]
      }
    }
  ],
  "shoppingEvents": []
}
```

### Listas e itens

| Objeto | Campos obrigatórios | Campos opcionais e regras |
|---|---|---|
| Registro em `shoppingLists` | `createdAt`, `revision`, `list` | `createdAt` é um timestamp inteiro em milissegundos. `revision` é inteiro de `0` a `Number.MAX_SAFE_INTEGER - 1`. Derivar a chave do IndexedDB de `list.id`. Na exportação de registros legados, preencher `revision` ausente com `0`. |
| Lista ou snapshot em evento | `id`, `status`, `items` | `status` é `planning`, `shopping`, `review` ou `completed`. `archived` é booleano quando presente, com ausência equivalente a `false`. Proibir `archived: true` em `completed`. `completedAt`, quando presente, é timestamp e só aparece em `completed`. Aceitar sua ausência em listas concluídas legadas. |
| Item ou snapshot de item | `id`, `name`, `plannedQuantity`, `checked`, `purchasedQuantity`, `unitPriceCents` | `checked` é booleano. Quantidades são inteiros positivos ou `null`. Preços são inteiros em centavos ou `null`. `desiredUnitPriceCents` é opcional, com ausência equivalente a `null`. `plannedQuantitySource` aceita `default`, `entered` ou `copied` e exige quantidade conhecida. `default` exige quantidade igual a `1`. `unitPriceSource` aceita `reference` ou `entered` e exige preço conhecido. Preservar a ausência de origem em registros antigos. |

- Em itens com `quantityUnit: "kg"`, as quantidades são expressas em gramas e os campos de preço em centavos representam o valor da porção. O peso planejado é obrigatório e a origem `default` é inválida. A ausência de `quantityUnit` preserva a contagem inteira e o preço por unidade dos arquivos anteriores.
- IDs são strings não vazias, sem espaços nas extremidades ou caracteres de controle. Exigir IDs únicos entre as listas, entre os eventos e entre os itens de uma mesma lista ou snapshot. A mesma identidade de um item pode se repetir nos eventos que o descrevem. Usar índices de IDs com `Map` ou equivalente, inclusive para validar chaves dinâmicas de subtotais.
- Uma lista em `planning` pode estar vazia. Seus itens ficam desmarcados, com quantidade comprada e preço pago nulos. Listas em `shopping` ou `review` têm pelo menos um item e podem ter preços pendentes. Um item marcado precisa ter quantidade comprada. Nesses estados e em `completed`, um item desmarcado pode conservar valores de um check anterior. Esses valores ficam fora do total pago. Aceitar `plannedQuantity: null` nos itens extras legados.
- Uma lista em `completed` tem pelo menos um item marcado e todos os marcados têm quantidade comprada e preço preenchidos. `0` é válido. Conferir subtotais e somas da estimativa e da compra com as regras de Domain. A ordem depende das revisões e das relações entre eventos. Preservar timestamps válidos do arquivo mesmo quando os relógios dos aparelhos diferirem.

### Histórico de compra

Cada evento exige `id`, `listId`, `occurredAt`, `currency: "BRL"`, `schemaVersion: 1`, `stage`, `revision` e `name`. Aplicar os campos da variante abaixo. `listId` referencia uma lista incluída no arquivo. A revisão é positiva e não excede a revisão dessa lista. Vários eventos podem usar a mesma revisão. Listas antigas podem ter revisão `0` e histórico vazio. A validação usa os snapshots e as referências do arquivo, pois nem toda mudança de etapa gera um evento.

| `name` | Campos adicionais obrigatórios e verificações |
|---|---|
| `list_created`, `list_duplicated` | `list` é um snapshot em `planning` com o mesmo ID de `listId`. `stage` é `planning`. |
| `list_archived`, `list_restored` | Só os campos comuns. `stage` é `planning`, `shopping` ou `review`. |
| `list_item_added`, `list_item_removed` | `item` é o snapshot completo. Adição e remoção aceitam `planning` ou `shopping`. A remoção registra o estado anterior da lista, inclusive quando a exclusão do último item a leva de volta a `planning`. |
| `list_item_updated` | `before` e `after` são snapshots do mesmo item. `field` é `price` ou `quantity`. Exigir mudança no campo indicado ou na sua origem quando aplicável, aceitando as atualizações de quantidade e preço de compra decorrentes da regra de Domain. `stage` é `planning` ou `shopping`. |
| `shopping_item_marked`, `shopping_item_unmarked` | `before` e `after` são snapshots do mesmo item. Marcar altera `checked` de `false` para `true`. Desmarcar faz o inverso. `stage` é `shopping` ou `review`. |
| `review_item_updated` | `before` e `after` são snapshots do mesmo item marcado. Verificar mudança na quantidade comprada, no preço cobrado ou na origem do preço. `stage` é `review`. |
| `purchase_completed` | `list` é o snapshot concluído e pertence a `listId`. `stage` é `review`. `totalCents`, `unboughtCount` e `itemSubtotalsCents` devem corresponder aos cálculos do snapshot. O mapa tem exatamente as chaves dos itens do snapshot e valores nulos para os itens desmarcados. Aceitar no máximo uma conclusão por lista e conferir que seu snapshot equivale à lista concluída restaurada. |
| `item_check_location_resolved` | `checkEventId`, `itemId`, `observedAt` e `location`. `stage` é `shopping`. Referenciar `shopping_item_marked` da mesma lista, item e revisão, gravado em `shopping`. `observedAt` é timestamp. `location.result` aceita `available`, `unsupported`, `denied`, `unavailable` ou `timeout`. Só `available` admite e exige `latitude` entre -90 e 90, `longitude` entre -180 e 180 e `accuracy` finita, em metros, maior ou igual a zero. |

Nos eventos com `before` e `after`, conferir que só mudaram os campos previstos pela operação de Domain. Quando houver um evento de criação ou duplicação, ele é único pela lista e tem revisão `1`. Quando houver conclusão, sua revisão é a revisão final da lista. Uma observação assíncrona conserva a revisão do check que a originou.

## Validações comuns e gravação

1. **Entrada.** Ler como UTF-8 válido e JSON com um único objeto na raiz. Recusar chaves duplicadas em qualquer nível, campos adicionais, tipos incorretos e versões incompatíveis, inclusive de eventos. Validar o conteúdo pelo discriminador. A extensão, o MIME e a procedência servem apenas à seleção do arquivo. O limite inicial é de 8 MiB para backup, 512 KiB e 1.000 itens para lista avulsa, e 12 níveis de profundidade na leitura. As mesmas cotas de tamanho valem para exportação, arquivo e colagem. Informar o excesso sem truncar os dados. [RFC 8259](https://www.rfc-editor.org/rfc/rfc8259)
2. **Valores.** Exigir notação inteira sem ponto ou expoente nos campos inteiros e conferir a faixa antes de usar o número. Quantidades vão de `1` a `Number.MAX_SAFE_INTEGER`. Preços, totais e contagens vão de `0` ao mesmo limite. Verificar overflow em cada multiplicação e soma. Permitir `null` apenas nos campos indicados. Timestamps são inteiros não negativos representáveis em `Date`. Verificar que as datas de criação deixam margem para a próxima data gerada pelo repositório. Validar o calendário de `exportedAt` e conferir o formato ao converter de volta para UTC. Nomes são strings cujo conteúdo permanece não vazio após remover espaços das extremidades. Na lista avulsa, salvar o nome aparado em uma única linha, sem caracteres de controle. Exibir os nomes como texto.
3. **Estrutura e referências.** Validar os DTOs completos antes da prévia e reconstruí-los campo a campo. Aplicar as regras dos itens também a cada snapshot, recalcular os totais e validar as referências dos eventos. Quando o formato evoluir, validar pelo schema da versão declarada, migrar e validar o resultado no formato vigente. Mostrar erros com caminho de campo, como `items[2].quantity`, e permitir escolher ou colar uma entrada corrigida.
4. **Adição e substituição.** Na confirmação do backup, reavaliar colisões na transação. Em **Adicionar dados**, comparar os registros normalizados por valor, desconsiderando a ordem das chaves JSON e preservando a ordem dos itens. Ignorar IDs com registros idênticos e acrescentar os ausentes. Uma divergência por ID impede a aplicação de todo o arquivo nesse modo. Conferir referências entre os dados existentes e os novos após a combinação. Em **Substituir dados**, limpar listas, eventos e fila do GA4 na mesma transação que grava todos os registros restaurados. A adição mantém a fila atual. Ambos os modos restauram o histórico sem projetar os eventos antigos para o GA4.
5. **Criação da lista.** Usar os use cases de criação e as regras de Domain com IDs e datas gerados pelo app. Gravar um rascunho e seu evento local `list_created` em uma transação. A projeção de analytics, quando ativa, usa a contagem de itens já prevista para uma criação. Bloquear a confirmação enquanto a operação estiver em andamento. Manter o mesmo ID para uma retentativa da mesma confirmação. Uma nova importação confirmada cria outra lista.
6. **Concorrência e falhas.** Manter a revisão global em um store de metadados e incrementá-la com cada alteração durável, inclusive observações de localização. Se ela mudar entre a prévia e a confirmação de um backup, recalcular a prévia. A substituição incrementa também a geração do conjunto. Escritas e observações provenientes da geração anterior são recusadas na transação. Informar sucesso somente no evento `complete` do IndexedDB. Aborto, falta de espaço ou validação inválida deixam o conjunto anterior intacto. Após o commit, notificar outras abas por `BroadcastChannel` quando disponível. Ao voltar ao primeiro plano, conferir a revisão para atualizar a tela. [Commit no IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event) · [Broadcast Channel API](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API)

## Arquitetura

| Camada | Responsabilidade |
|---|---|
| Presentation | Selecionar ou colar o JSON, baixar um `Blob`, renderizar a prévia e confirmar a operação. Liberar a URL temporária após o início do download. |
| Application | Expor `exportBackup`, `previewBackupImport`, `importBackup`, `exportShoppingList`, `previewShoppingListImport` e `importShoppingList`. Definir DTOs, parser, validação, migradores e o port `BackupRepository`. Os casos de uso operam com texto e DTOs. |
| Domain | Fornecer as regras de preços, quantidades, estados e totais. A validação de importação reaproveita essas regras para construir ou conferir os dados. |
| Infrastructure | Implementar `BackupRepository` na conexão IndexedDB existente. Exportar com leitura consistente dos stores de listas e eventos. Usar uma transação de escrita que cubra os stores afetados na confirmação. A lista avulsa usa `ShoppingListRepository` para criar o rascunho e seu evento. |
| Composition root | Injetar os use cases e adapters na PWA. |

O arquivo, os IDs, os preços e os detalhes de erro ficam fora da telemetria da operação de backup. O arquivo avulso oferece uma representação própria para a transcrição e para transferir planejamentos entre pessoas. [Liberação de URLs temporárias](https://developer.mozilla.org/en-US/docs/Web/API/URL/revokeObjectURL_static) · [Transações do IndexedDB](https://w3c.github.io/IndexedDB/#transaction-scheduling)

## Opções consideradas

| Opção | Benefício | Custo ou risco |
|---|---|---|
| Dois formatos JSON versionados | O backup preserva o histórico completo. A lista avulsa é curta o suficiente para escrever ou gerar com IA. | Dois contratos precisam de documentação, validação e testes de compatibilidade. |
| Usar o formato completo para qualquer exportação | Reutiliza um único contrato. | Uma transcrição teria de fornecer estados, IDs e metadados. Aumenta a chance de gerar dados inconsistentes ou de compartilhar histórico por engano. |
| CSV para a lista avulsa | Facilita a edição em planilhas. | Exige regras de delimitadores, aspas e formatação de preços, além do JSON do backup. |
| Backup remoto com conta | Pode recuperar dados após a perda do aparelho original. | Exige autenticação, armazenamento, conexão e operação de um serviço. |

## Critérios de validação

- Exportar e restaurar um backup offline em outra instalação. Comparar listas, estados, preços, origem dos valores, ordem, revisões e histórico, incluindo itens removidos, coordenadas e preço zero. Cobrir listas legadas sem data de conclusão, sem origem de valores ou sem eventos.
- Importar o exemplo gerado por IA por arquivo e por colagem. Conferir o padrão de quantidade, o preço pendente, preço zero, acentos e nomes repetidos. Exportar uma lista de cada estado e reimportá-la como novo rascunho com IDs próprios. Conferir que o arquivo avulso carrega apenas os dados do planejamento.
- Testar JSON inválido, chaves duplicadas, campos extras, formatos e versões incorretos, arquivo acima do limite, nomes vazios, números em string, frações, overflow, IDs duplicados, timestamps inválidos, conclusão incompleta, totais adulterados e observações com referências ou coordenadas inválidas. Conferir que nenhuma entrada rejeitada grava dados.
- Reimportar um backup em **Adicionar dados** e confirmar idempotência. Simular conflito por ID, mudança em outra aba após a prévia, confirmação repetida e falha durante a substituição. Conferir preservação dos dados atuais quando a transação abortar, bloqueio de observações atrasadas e ausência de reenvio dos eventos restaurados.
