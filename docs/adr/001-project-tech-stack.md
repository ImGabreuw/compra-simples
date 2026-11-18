# ADR 001 da stack e da arquitetura da lista de compras

17 de novembro de 2026

## Contexto

Depois de preparada no aparelho, a lista precisa abrir, registrar checks e guardar a revisão mesmo com sinal ruim no supermercado. Uma PWA estática permite entregar a primeira versão por URL e publicar ajustes entre rodadas com usuários. As regras da compra e o histórico precisam acompanhar a evolução da interface e do armazenamento.

## Decisão

Usar React, TypeScript, Vite e `vite-plugin-pwa` em uma PWA estática publicada por HTTPS. O IndexedDB guarda as listas no aparelho. O plugin usa Workbox com `generateSW` para gerar o service worker e preparar o cache dos arquivos do build. O ambiente de desenvolvimento usa Node.js 24 LTS e npm com lockfile.

A escolha pressupõe familiaridade com React para manter os componentes e os formulários. O build estático simplifica a publicação, enquanto o plugin reduz o código de cache que o projeto precisa manter. Os arquivos do app ficam no cache do service worker. Os registros de compra ficam no IndexedDB, com esquema versionado. [Vite PWA](https://vite-pwa-org.netlify.app/guide/) · [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)

## Opções consideradas

| Tecnologias | Prós | Contras |
|---|---|---|
| React + TypeScript + Vite + `vite-plugin-pwa` | Componentes reutilizáveis, publicação estática e precache gerado no build. | Adiciona um runtime de interface e um plugin de build. Atualizações de Vite e do plugin exigem atenção à compatibilidade. |
| JavaScript nativo + Vite + `vite-plugin-pwa` | Menos dependências de interface e suporte ao mesmo fluxo de publicação. | O projeto mantém o código que sincroniza o DOM e os formulários com o estado da compra. |
| Preact + TypeScript + Vite + `vite-plugin-pwa` | Componentes com um runtime menor e a mesma integração de PWA. | Bibliotecas React podem exigir `preact/compat` e testes adicionais. |
| Next.js + TypeScript + Serwist | Estrutura de rotas e layouts e possibilidade de reaproveitar uma base Next.js. | A exportação estática e o precache exigem configuração específica do framework. |
| React + TypeScript + Vite + Service Worker e Cache API nativos | Menos dependências de build e controle direto sobre as regras de cache. | O projeto mantém o inventário de arquivos, a invalidação do cache e a ativação de novas versões. |

[Diferenças entre Preact e React](https://preactjs.com/guide/v11/differences-to-react/) · [Exportação estática do Next.js](https://nextjs.org/docs/app/guides/static-exports) · [Guia de PWA do Next.js](https://nextjs.org/docs/app/guides/progressive-web-apps)

## Arquitetura

| Termo | Caminho | Responsabilidade |
|---|---|---|
| Domain | `src/domain` | Modela listas e itens. Define transições, validações e cálculos em funções TypeScript que recebem e devolvem dados. |
| Application | `src/application` | Implementa os use cases de criar, marcar, revisar e concluir uma lista. Define `ShoppingListRepository`, o port de leitura e gravação. |
| Infrastructure | `src/infrastructure/indexeddb` | Implementa o port com um IndexedDB adapter. Cuida das transações, das migrações do esquema e dos erros de armazenamento. |
| Presentation | `src/presentation` | Renderiza as telas React, mantém o estado temporário dos formulários e apresenta os resultados dos use cases. |
| Composition root | `src/main.tsx` | Conecta os use cases ao IndexedDB adapter e inicia a interface. |

A interface chama os use cases, que aplicam as regras do Domain. O port usa tipos do Domain, e o use case recebe sua implementação no Composition root. Assim, trocar a interface ou o armazenamento concentra as mudanças nos módulos que integram essas tecnologias. Os testes das regras e dos use cases podem rodar no Node com uma implementação em memória do mesmo port.

Ao marcar um item, o use case `setItemChecked` aplica o estado escolhido à lista atual. O IndexedDB adapter lê e grava a lista na mesma transação. A interface confirma o check após o commit. Em caso de falha, informa o erro e exibe o último estado salvo. [Transações no IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB)
