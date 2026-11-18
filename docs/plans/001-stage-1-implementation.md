# Plano de implementação do estágio 1

17 de novembro de 2026

## Hipótese e recorte

Uma lista que pode ser marcada no corredor e conferida pelo cupom ajuda a lembrar o que comprar e a consultar depois o gasto por produto e no total, com pouco esforço durante a compra.

O primeiro teste usa uma ida a um supermercado e um cupom detalhado cujo total corresponda à soma dos itens. O usuário prepara a lista com nome e quantidade, marca o que colocou no carrinho e abre a revisão depois de pagar. Na revisão, pode corrigir um check, registrar um item extra do cupom e informar quantidades e preços pagos. A compra concluída fica disponível para consulta no aparelho.

O recorte inicial usa produtos contados por unidade. Preço desejado e inclusão rápida no corredor entram no estágio 2. Compras em várias lojas e conciliação do valor do caixa, inclusive descontos gerais, entram no estágio 3. Categorias e rotas são hipóteses de etapas posteriores.

## Fluxo e dados

| Estado | Ação | Resultado |
|---|---|---|
| Em planejamento | Iniciar compra | A lista fica **Comprando** com os itens planejados. |
| Comprando | Marcar, desmarcar ou revisar compra | Cada check é salvo no aparelho. **Revisar compra** abre a conferência pelo cupom. |
| Em revisão | Concluir compra | A lista fica **Concluída** após conferir quantidade e preço unitário de todos os itens comprados. |
| Concluída | Consultar compra | A lista mostra quantidade comprada, preço unitário, subtotal dos itens com mais de uma unidade e total. |

O modelo mantém a quantidade planejada em campo próprio. A quantidade escolhida na revisão e o preço unitário pago determinam o subtotal. O preço é armazenado em centavos. Um campo vazio fica pendente e um preço igual a zero representa um valor informado. Itens que ficaram por comprar aparecem como tal e ficam fora do total.

## Implementação

As tarefas são sequenciais e cada uma pode ser entregue em um commit. Os caminhos de código seguem a divisão entre Domain, Application, Infrastructure e Presentation. [ADR 001 da stack](../adr/001-project-tech-stack.md) · [ADR 002 da interface](../adr/002-project-web-tech-stack.md)

### 1. Preparar o build e a PWA

Configurar React, TypeScript e Vite no repositório existente, com Node.js 24 LTS e lockfile do npm. Integrar Tailwind CSS v4 e shadcn/ui com Radix UI na camada `Presentation`, usando o tema padrão. Configurar manifesto e service worker com `vite-plugin-pwa` e `generateSW`. Incluir no precache os recursos essenciais da interface. A tela inicial deve abrir após o primeiro acesso online, inclusive sem rede.

Criar os scripts `npm run typecheck`, `npm test` com `node:test` e `npm run build`. Rodar `npm ci`, a verificação de tipos e o build. Conferir o resultado de produção com `npm run preview` e publicar uma versão de teste por HTTPS para os celulares. Conferir a compatibilidade das versões de Vite e do plugin de PWA no lockfile e o escopo do service worker no endereço usado.

### 2. Criar e retomar uma lista

Implementar o modelo em `src/domain`, os use cases em `src/application` e o `ShoppingListRepository`. Criar o adapter IndexedDB em `src/infrastructure/indexeddb`, com esquema versionado e uma transação por alteração da lista. Conectá-lo à tela em `src/presentation` pelo composition root.

Na tela de planejamento, adicionar itens pelo nome, com quantidade inicial 1 e opção de ajustar. Ao reabrir, retomar a lista salva. Testar com `npm test` a validação de nome e de quantidade inteira positiva. No navegador, criar uma lista, adicionar dois itens, ajustar uma quantidade e reabrir para conferir os valores. A interface deve informar se a gravação local falhar.

### 3. Marcar itens no mercado e provar o uso offline

Adicionar **Iniciar compra** e um checkbox com rótulo por item. O use case `setItemChecked` grava o estado escolhido na lista atual. O primeiro check preenche a quantidade comprada com a quantidade planejada, que pode ser ajustada na revisão. A interface confirma o check depois do commit no IndexedDB. Se a escrita falhar, exibe a falha e mantém o último estado salvo.

Rodar `npm test` para a transição e para a mudança de check. Na versão publicada, preparar a lista online, fechar o app, ativar o modo avião e reabrir. Marcar e desmarcar com um toque, fechar e checar se o último estado confirmado foi preservado. Repetir com sinal instável e registrar os aparelhos testados. No iPhone, preparar a lista no mesmo modo de acesso usado no teste, pelo navegador ou pela tela inicial.

### 4. Conferir os itens pelo cupom

Adicionar **Revisar compra** e persistir o progresso da revisão. Permitir corrigir checks, informar quantidade comprada e preço unitário e incluir um item extra do cupom, com quantidade inicial 1. Mostrar preço unitário e subtotal quando a quantidade for maior que 1. Com preços pendentes, somar os valores preenchidos e sinalizar que o total é parcial.

Rodar `npm test` para valores em centavos, subtotal, exclusão dos itens que ficaram por comprar e separação entre preço vazio e zero. No navegador, alterar de 12 para 6 a quantidade comprada de um item, incluir um extra, fechar e reabrir a revisão. A quantidade planejada e os dados da revisão devem continuar disponíveis.

### 5. Concluir e consultar a compra

Adicionar **Concluir compra** e a consulta do resumo salvo. O use case valida se todos os itens comprados têm quantidade e preço conferidos. Enquanto faltar um dado, a lista fica **Em revisão** e a tela indica o item pendente. Ao concluir, confirmar em uma ação os itens que ficaram por comprar, quando houver.

Rodar `npm test` para tentativa de concluir com preço pendente e para conclusão com os valores completos. Na versão publicada, concluir em modo avião, fechar o app e reabrir para conferir a compra. Publicar uma segunda versão na mesma origem e verificar que a lista já salva continua disponível. Se houver mudança de esquema, testar leitura e nova gravação após a migração.

## Primeiro teste de produto

Antes da ida, usar um cupom de exemplo para conferir a jornada completa. Na compra real, usar a lista no corredor e deixar a digitação de preços para a revisão. Registrar se o usuário conseguiu lembrar o que precisava comprar, se cada check exigiu só um toque e onde precisou voltar à lista ou ao cupom para corrigir algo.

Depois de concluir, comparar os subtotais e o total com o cupom. Incluir no teste uma quantidade diferente da planejada, um item extra e um item que ficou por comprar. Se faltar o preço de um comprado ou o cupom for perdido, a compra fica em revisão pela regra inicial. Registrar a situação para decidir se um estágio posterior deve permitir concluir com total parcial.
