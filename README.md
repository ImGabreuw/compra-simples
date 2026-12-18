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

## Segurança e CI

A configuração de segurança segue o [Agentic Starter](https://github.com/ImGabreuw/agentic-starter/tree/master), com um único job obrigatório, `security-check`, em `.github/workflows/ci.yml`.

- Pull requests para `master` verificam segredos em commits e no conteúdo atual. Os demais scanners executam conforme os arquivos alterados.
- A auditoria completa executa aos sábados às 06:23 UTC e pode ser iniciada manualmente em **Actions → CI → Run workflow**. Não há uma execução adicional após cada merge.
- Apenas execuções manuais e agendadas na branch padrão salvam os caches dos scanners.
- O OSV-Scanner analisa dependências pelo lockfile. O CI bloqueia vulnerabilidades com CVSS igual ou superior a 7, severidade desconhecida e erros de execução; vulnerabilidades abaixo desse limite não bloqueiam a PR. Semgrep analisa código, actionlint valida workflows e Zizmor audita a segurança dos workflows a partir de severidade média.
- O Dependabot verifica atualizações npm e GitHub Actions semanalmente, com cooldown de sete dias para atualizações de versão. Atualizações de segurança não aguardam esse cooldown.

### Configuração do repositório no GitHub

Em **Settings → General**, habilite apenas squash merge e a exclusão automática de branches após merge. Desabilite auto-merge.

Em **Settings → Actions → General**:

- Permita somente as Actions necessárias: `actions/checkout`, `actions/cache/restore`, `actions/cache/save`, `dorny/paths-filter`, `aquaproj/aqua-installer`, `astral-sh/setup-uv` e `zizmorcore/zizmor-action`. Se a política também verificar dependências de Actions compostas, permita `github/codeql-action/upload-sarif`.
- Exija Actions fixadas por SHA completo.
- Exija aprovação de todos os colaboradores externos para executar workflows; mantenha tokens de escrita e secrets indisponíveis para PRs de forks.
- Use permissões padrão de leitura e desative a criação e aprovação de PRs por Actions.

Em **Settings → Rules → Rulesets**, configure um ruleset ativo para a branch padrão `master`, sem bypass:

- Restrinja exclusões, force pushes e merges que não preservem o histórico linear.
- Exija PR (zero aprovações obrigatórias), resolução de conversas e branch atualizada antes do merge.
- Exija os checks `security-check` (GitHub Actions) e `Vercel` (Vercel).

Na migração do CI antigo, aguarde o novo check aparecer na PR e passar. Substitua os três checks antigos (`Dependency vulnerability audit`, `Static source analysis` e `Scan full Git history`) pelo novo check, sem remover o da Vercel. Ative a proteção antes do merge. Após integrar, execute o CI manualmente em `master` para realizar a auditoria completa e preencher o cache.

Em **Settings → Advanced Security**, habilite dependency graph, Dependabot alerts, malware alerts, security updates, private vulnerability reporting, Secret scanning e Push protection onde disponíveis.
