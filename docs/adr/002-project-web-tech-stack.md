# ADR 002 da stack e das práticas de interface

17 de novembro de 2026

## Contexto

As telas de planejamento, compra e revisão usam os mesmos controles em situações diferentes. No corredor, marcar um item precisa levar um toque. Na revisão, quantidades, preços e erros de preenchimento precisam estar visíveis. A interface deve atender a esses fluxos com componentes reutilizáveis e pouca manutenção de CSS.

## Decisão

Usar Tailwind CSS v4 com `@tailwindcss/vite` para os estilos e shadcn/ui com base Radix UI para os componentes interativos. Adotar o tema padrão do preset e usar seus tokens e variantes. Para as primeiras telas, começar com `Button`, `Checkbox`, `Input` e `Label`, conforme cada controle entrar em uso. [Tailwind CSS com Vite](https://tailwindcss.com/docs/installation/using-vite) · [shadcn/ui com Vite](https://ui.shadcn.com/docs/installation/vite) · [Checkbox do shadcn/ui com Radix](https://ui.shadcn.com/docs/components/radix/checkbox)

O código adicionado pelo shadcn/ui fica versionado no projeto, junto com o lockfile. Isso permite ajustar o componente onde ele é definido. Ao atualizar um componente, revisar o diff do código e das dependências que a CLI alterou. [Como o shadcn/ui distribui componentes](https://ui.shadcn.com/docs)

## Opções consideradas

| Tecnologias | Prós | Contras |
|---|---|---|
| CSS nativo ou CSS Modules com componentes próprios | Poucas dependências de estilo e controle direto sobre o CSS. | O projeto mantém os estilos, os estados visuais e o comportamento dos controles. |
| Tailwind CSS com componentes próprios | Utilitários compartilhados para layout, espaçamento e responsividade. | A equipe define cada controle reutilizável e suas variantes. |
| Tailwind CSS + shadcn/ui + Radix UI | Controles estilizados, tema compartilhado e primitives com suporte a teclado e foco. | As classes podem alongar o JSX. Cada componente adicionado traz código local e pode trazer dependências. |

## Organização da interface

| Termo | Caminho | Responsabilidade |
|---|---|---|
| UI primitives | `src/presentation/components/ui` | Hospeda os componentes do shadcn/ui e suas variantes visuais. |
| Screen components | `src/presentation/components` | Compõe controles para tarefas da compra, como `ShoppingListItem` e `PurchaseReview`. |
| Theme | `src/presentation/styles/globals.css` | Concentra os imports do Tailwind, as variáveis CSS do tema e os estilos globais. |

Em `components.json`, apontar `aliases.ui` para `@/presentation/components/ui`, `aliases.utils` para `@/presentation/lib/utils` e `tailwind.css` para o arquivo do tema. Resolver `@` para `src` no Vite e no TypeScript. A camada Presentation chama os use cases e exibe os resultados. As validações, os cálculos e as transições da compra pertencem ao Domain e ao Application. [Configuração de components.json](https://ui.shadcn.com/docs/components-json)

## Práticas de implementação

- Usar classes Tailwind para layout, espaçamento, tipografia e estados responsivos. Quando um padrão se repetir, reaproveitar um componente ou uma variante. Reservar CSS próprio para casos em que as classes deixem a intenção difícil de ler.
- Aplicar tokens semânticos como `background`, `foreground` e `primary`. Ajustar cor, contraste e raio no tema quando a mudança precisar valer para vários componentes. Para estilos condicionais, mapear cada estado para classes completas que o Tailwind consiga detectar no build. [Tema do shadcn/ui](https://ui.shadcn.com/docs/theming) · [Detecção de classes do Tailwind](https://tailwindcss.com/docs/detecting-classes-in-source-files)
- Na lista, associar o nome do produto ao checkbox e deixar uma área de toque confortável. Confirmar o check quando a gravação local terminar. Na revisão, rotular os campos e mostrar erros junto ao campo afetado. Manter o foco visível e usar texto para comunicar estados que também têm cor. [Acessibilidade no Radix UI](https://www.radix-ui.com/primitives/docs/overview/accessibility)
- Servir o CSS compilado e os recursos essenciais no build estático para que o service worker possa incluí-los no precache. Tailwind CSS v4 tem como base Safari 16.4, Chrome 111 e Firefox 128. Usar utilitários compatíveis com os navegadores atendidos. [Compatibilidade do Tailwind CSS](https://tailwindcss.com/docs/compatibility)
