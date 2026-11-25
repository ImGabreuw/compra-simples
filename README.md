# Compra Simples

PWA para planejar uma lista, marcar os produtos no mercado e conferir o gasto pelo cupom.

## Rodar localmente

Com Node.js 24 LTS e npm:

```sh
npm ci
npm run dev
```

```sh
npm test
npm run typecheck
npm run build
npm run preview
```

Para testar a PWA, use o build de produção. Abra a lista online e aguarde **Pronto offline**. Depois, desligue a conexão e reabra no mesmo navegador ou na mesma instalação da tela inicial. Os checks e a revisão são salvos no aparelho.

O [plano do estágio 1](docs/plans/001-stage-1-implementation.md) tem o roteiro da primeira compra e da conferência pelo cupom.

Os testes de navegador usam Chromium e iniciam uma prévia do build de produção para exercitar o cache da PWA.

```sh
npx playwright install chromium
npm run test:e2e
```

## Google Analytics

Defina `VITE_GA_MEASUREMENT_ID` no ambiente de build para habilitar o envio ao GA4. Para testar em uma propriedade de teste pelo DebugView, defina também `VITE_GA_DEBUG=true`. O histórico de alterações e compras funciona localmente em qualquer build. A [ADR 004](docs/adr/004-product-analytics.md) descreve a configuração do fluxo web e os parâmetros dos eventos.
