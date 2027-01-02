# Handoff — Lista de Jogos

Estado, comandos e contratos para quem continuar (pessoa ou agente).
Regras de desenvolvimento: [AGENTS.md](AGENTS.md). Checklist de
infraestrutura: [docs/auditoria-infra.md](docs/auditoria-infra.md).

## O que é

Site estático de lista de jogos (PT-BR/EN) no **GitHub Pages**, com API
opcional em **Cloudflare Worker** (`worker/`) e banco **Neon PostgreSQL**
(para rating/review persistidos). Capas versionadas em `assets/covers/`
com thumbs WebP em `assets/covers/thumbs/` (cards) — originais só no
modal (zoom sem perda).

- Site: `https://eduardosfragoso.github.io/lista-de-jogos/`
- API: `https://lista-api.eduardosfragoso.workers.dev` (`/api/ping`,
  `/api/games`, `/api/login`, ...)
- Dados: `data/games.json` (fonte da verdade para render) + Neon
  (sincronizado por `worker/sync-db.mjs` / workflow `sync-neon`).

## Estrutura

```text
assets/          frontend (css, js, covers, fonts); em assets/js/,
                 i18n.js (dicionários PT-BR/EN), games.js (funções puras
                 de lista: título, seções, filtro, agrupamento,
                 starsText, computeEdits, notesText) e main.js (render +
                 estado; o renderList foi extraído em renderEmptyState,
                 buildSectionHeader, addOpenListeners, buildCardBody e
                 buildGameItem, o openModal em buildModalFields,
                 buildRatingPicker, buildReviewEditor, buildModalActions,
                 buildSaveHandler e buildCopyHandler, e o openConfig em
                 buildConfigField, buildConfigInputs, buildLoginHandler,
                 buildLogoutHandler e buildConfigActions — todas ≤ 38 linhas,
                 prova de equivalência por DOM + interação)
data/            games.json + sql pontuais
worker/          Cloudflare Worker (src/index.js, sync-db.mjs, schema.sql,
                 seed.sql)
tools/           scripts vivos: alerta-falha, audit-covers, backup-notas,
                 ci-status, fetch-covers, generate-seed, make-thumbs,
                 pr-status, restore-notas
test/            vitest (18 arquivos, 320 testes): alerta-falha,
                 backup-notas, covers, csp, dependabot, dependencias,
                 games, i18n, restore-notas, sync-db, worker,
                 worker-rotas, workflows e frontend/ (jsdom + helpers;
                 carregamento, config, config-extracao, fechamento,
                 modal)
.github/         workflows (backup-notas, deploy-pages, deploy-worker,
                 lint, monitor-health, sync-neon)
docs/            checklists: auditoria de infraestrutura e
                 configuração do repositório; auditoria de 2026-11
```

Sobre os dados: `data/games.json` é o catálogo (fonte da verdade para
render, com **ids estáveis — NUNCA renumerar**); `rating`/`review`
existem **só no Neon**; jogos novos entram **somente** pelo
`data/games.json` (não existe mais `POST /api/games` no Worker).

## Comandos

```bash
npm install        # setup (raiz); worker/ tem package próprio
npm run check      # prettier --check + eslint + stylelint (a suíte é o npm test)
npm test           # vitest — os testes; rode junto com o check
npm run thumbs     # gera thumbs WebP faltantes/atualizadas (sharp)
cd worker && npm run sync-db  # aplica games.json no Neon (usa DATABASE_URL local)
```

Todos os comandos acima devem passar verde antes de qualquer commit.

No Windows/PowerShell com política de scripts restrita, `npm` (que é um
`.cmd`) pode ser bloqueado: use `npm.cmd run check`, `npm.cmd test` etc.

## Contratos que não podem quebrar

- **Merge na main: apenas "Rebase and merge"** — configurado nas settings
  do repo e reforçado pelo ruleset "protege main" (PR obrigatório, check
  `ESLint + Stylelint + Prettier + testes`, linear history, block force
  pushes). Nada de squash/merge commit.
- Publicação do Pages: **workflow `.github/workflows/deploy-pages.yml`**
  empacota só o frontend (`index.html`, `assets/`, `data/games.json`);
  Nada mais (worker/, docs/, dumps) fica acessível por URL. Qualquer
  arquivo novo do frontend precisa entrar no passo "Monta o pacote" do
  workflow. Nenhum arquivo com segredo pode ser versionado mesmo assim
  (o histórico é público).
- O Worker deve responder `/api/ping` **sem** tocar no banco (rota antes
  do check de `DATABASE_URL`) — o monitor de saúde usa isso para o Neon
  poder dormir (scale-to-zero).
- `corsHeaders` deve exigir origem explícita para `allow-credentials` —
  nunca `*` com credenciais.
- Login (`/api/login`) tem rate limit em memória: 5 tentativas/min por
  IP → 429. É **best effort** (memória do isolate, reinicia a cada
  deploy) e é o único limite: as rotas de escrita não têm rate limit
  (a autenticação por Bearer, que permitia tentativas sem limite, foi
  removida).
- **Escrita só com cookie de sessão** (login do site): o header
  `Authorization: Bearer` foi removido, e `POST /api/games` não existe
  mais (jogos novos entram só pelo `data/games.json`). PATCH exige
  sessão válida **e** origem permitida.
- `sync-db` tem as guardas **G1** (mais de 3 ids existentes com título
  normalizado — trim + minúsculas — diferente do JSON sugere
  renumeração: aborta sem escrever nada) e **G2** (não apaga jogo que
  tenha rating ou review no Neon: aborta, mas o upsert já feito
  permanece). Liberáveis de propósito **só** com `SYNC_FORCE=1` — no
  workflow `sync-neon`, pelo input `force` do `workflow_dispatch`; em
  push o valor fica vazio.
- O backup das notas tem a **guarda de perda** (mais de 3 notas a menos
  que o backup anterior → não sobrescreve, exit 1), liberável com
  `BACKUP_ACEITAR_PERDA=1` — no workflow `backup-notas`, pelo input
  `aceitar_perda`.
- `test/workflows.test.mjs` trava a CI: toda `uses:` de terceiro
  fixada por SHA de 40 caracteres, `timeout-minutes` em todo job,
  `permissions:` no topo de todo workflow (nunca write-all) e
  `SYNC_FORCE`/`BACKUP_ACEITAR_PERDA` só na forma exata
  `SYNC_FORCE: ${{ inputs.force && '1' || '' }}` (idem
  `aceitar_perda`), apenas nos workflows correspondentes.
- **Driver `@neondatabase/serverless` 1.x**: chame `db.query(...)`,
  nunca `db("SQL", params)` (erro "can now be called only as a
  tagged-template"). Com `neon(url, { fullResults: true })` o retorno
  de `db.query` é `{ rows, rowCount }`; sem `fullResults` devolve um
  **array** de linhas (não `{ rows }`). `neonConfig.fetchFunction` é
  **global** (salve e restaure em testes).
- **Alerta de falha dos workflows**: `sync-neon`, `backup-notas` e
  `monitor-health` rodam `tools/alerta-falha.mjs` no fim do job —
  falha abre/comenta a Issue `[alerta] <workflow> falhou` (label
  `alerta-falha`); sucesso comenta "voltou a passar" e fecha. O
  `issues: write` fica SÓ no job (topo segue `contents: read`); o
  passo "passou" tem `continue-on-error: true`; o monitor-health não
  comenta em Issue já aberta (`ALERTA_SEM_COMENTARIO=1`, roda a cada
  30 min) e tem o input `simular_falha` para provar o alerta à mão.
- **CSP por meta no `index.html`**: o Pages não manda cabeçalhos HTTP,
  então a política vai em `<meta http-equiv="Content-Security-Policy">`
  no `<head>`, **antes de qualquer `<script>`/`<link>`** (travada por
  `test/csp.test.mjs`). `connect-src` só aceita a origem do Worker (a
  mesma do `monitor-health.yml`): trocar de Worker exige atualizar a
  CSP — outra URL digitada no site é bloqueada de propósito. O meta
  não suporta `frame-ancestors`, `report-uri` nem `sandbox`.
- Assunto do commit: até 70 caracteres; detalhe no corpo.

## Armadilhas conhecidas

- `sync-neon` (e `sync-db` local) tem guardas G1/G2 (renumeração de ids e
  tombstone com rating/review) que abortam com exit 1 — liberar de propósito
  com `SYNC_FORCE=1`.
- `grep -c` retorna exit 1 em contagem zero — cuidar em cadeias `&&`.
- Smart approve do Vibe bloqueia cadeias de push+`gh pr create` e
  `gh workflow run`: repetir/separar o comando, na 2ª tentativa costuma
  pedir confirmação ao usuário.
- O CI do `deploy-worker` dispara só em mudanças em `worker/*`.
- O monitor de saúde (cron `8,58 * * * *`) usa retry 5×20s para cobrir
  cold start do Neon e rede/redeploy; falha → Issue automática
  (`[alerta] Monitor de saúde falhou`) + e-mail do GitHub.
- Exceções de lint históricas: permissões de workflow são `contents: read`
  em todos os workflows; não afrouxar.
- **Actions fixas por SHA**: toda `uses:` de terceiro é `@<40 hex>` com a
  tag em comentário (ex.: `# v7.0.1`), vigiada por
  `test/workflows.test.mjs` (que também exige `timeout-minutes` em todo
  job e `permissions:` no topo, nunca `write-all`). Ao atualizar uma
  action, resolva o novo SHA com `git ls-remote`
  (tag anotada → linha `^{}`) e atualize o comentário junto.
- `lint.yml` tem o job `quality` (check obrigatório da ruleset) e o
  `auditoria-dependencias` (`npm audit --audit-level=high` na raiz e em
  `worker/`); o sync-neon aceita input booleano `force`
  (workflow_dispatch) que injeta `SYNC_FORCE=1` para liberar as guardas
  do sync-db de propósito — em push o valor fica vazio.
- `assets/js/` está decomposto (2026-12-13): `main.js` (692 linhas) é
  orquestração (estado, DOM, boot), `i18n.js` (94) são os dicionários e
  `games.js` (124) é a lógica pura. Nenhuma função do `main.js` passa de
  38 linhas — as maiores são `buildSaveHandler` (38) e `loadGames` (37).
  Rede de segurança: 320 testes verdes (`npm test`, 18 arquivos). O
  renderList foi extraído (PR 22) em funções menores com prova de
  equivalência por
  DOM (innerHTML de #game-list/#letter-nav e #count idênticos byte a
  byte: 364 jogos, PT/EN × 8 consultas × cenários com e sem edições
  locais; interação: click, Enter, Espaço com preventDefault e tecla
  que não abre). A rede de segurança atual é `test/frontend/*.test.mjs` (caracterização
  com jsdom, só nesses arquivos via docblock `@vitest-environment`): o
  `<body>` vem do index.html real, `db.js` é mockado com `vi.mock` e o
  `fetch` global cobre o `data/games.json`. Comportamentos atuais
  documentados nos testes (não são bugs a corrigir por conta própria):
  busca não ignora acento; nav de letras é só A–Z (seção de dígito fica
  sem entrada); no erro do PATCH a edição fica só em memória
  (`persistEdits` não roda no catch). **Corrigido em 2026-12** (mudança
  autorizada pelo dono): o fallback da API agora renderiza a lista
  estática e mostra o aviso "API indisponível — lista sem notas" no
  `#mode-badge` (traduzido, some quando a API volta a responder) — antes
  escrevia em `#status-line`, elemento inexistente, e a lista nunca
  renderizava. Nenhum acesso a `#status-line` fica sem checagem de null
  (o único restante é o do salvar do jogo, `if (status)`).
- **Secrets no Cloudflare por dashboard criam versões pendentes** que
  desafinam do deploy (`wrangler secret put` falha com "latest version
  ... isn't currently deployed"). Caminho confiável, sem clipboard:
  `wrangler versions secret put <NOME>` + `wrangler versions deploy
--version-id <id> --percentage 100 -y`.
- **Configuration-only settings do dashboard (ex.: Observability) podem
  ser sobrescritas pelo próximo deploy**: manter o `wrangler.toml` do
  repo espelhado (fecho do banner "Update your Wrangler configuration").
- **500 "erro interno do Worker" com banco** normalmente é autenticação
  (veja `wrangler tail`) — password velha na string, role errada; o log
  do Events do dashboard costuma truncar a causa.

## Banco: roles e recuperação

- **Verificado pelo dono em 2026-12-13**: a tabela `public.games`
  pertence ao role **`neondb_owner`** (`pg_tables`). Privilégios
  (`information_schema.role_table_grants`): `lista_app` = DELETE,
  INSERT, SELECT, UPDATE; `neondb_owner` = DELETE, INSERT, REFERENCES,
  SELECT, TRIGGER, TRUNCATE, UPDATE — o role da aplicação **não é
  dono** e não tem TRUNCATE/REFERENCES/TRIGGER.
- O handoff anterior dizia que Worker e sync-neon conectam com a role
  **`lista_app`**; isso **NÃO foi verificado para o Worker** (o valor
  do secret `DATABASE_URL` não é legível) — só se sabe que o role
  `lista_app` existe, com os privilégios acima. A role dona (
  `neondb_owner`) é só para DDL manual no SQL Editor (schema, grants).
- **Recomendação OPCIONAL, não implementada**: após a remoção do
  `POST /api/games`, o Worker só precisa de SELECT e UPDATE
  (INSERT/DELETE são do `sync-neon`); se Worker e CI usarem o mesmo
  role, considerar um role só do Worker (UPDATE restrito a `rating`,
  `review`, `updated_at`), validado **antes** numa branch do Neon.
- Secrets do Worker verificados em 2026-12-13 (`wrangler secret
list`): somente `ADMIN_PASSWORD`, `DATABASE_URL` e `SESSION_SECRET`,
  todos `secret_text`; `ALLOWED_ORIGIN` é variável do `wrangler.toml`.
- Após **DROP/recriação da tabela**, refazer os `grant` da `lista_app` —
  privilégios morrem com a tabela. Reconstrução completa: `schema.sql`
  - `seed.sql` no SQL Editor (perde apenas rating/review).

## Política de assinatura e autoria de commits

- Commits são feitos pelo Vibe com o trailer `Co-Authored-By: Mistral Vibe
<vibe@mistral.ai>`; **não há assinatura criptográfica exigida** hoje.
- A ruleset **não** exige _Require signed commits_ — segundo
  `docs/configuracao-repositorio.md`, a exigência deve ser testada num PR
  descartável antes de ligada (armadilha do rebase/squash de commits do
  agente).
- Push direto na `main` é bloqueado pela ruleset; todo trabalho entra por
  PR com merge **rebase only**.

## Pendências

- **Override do `ws` RECRIADO (2027-01-02, TEMPORÁRIO)**: novos
  advisories high do `ws` (GHSA-rx28-c24h-x234, w7p6-25gg-jppr,
  8862-65x6-997w, 25qv-j4h4-x525; faixa **8.0.0–8.23.3**, corrigido em
  8.23.4) atingem o `ws@8.23.1` fixado pelo miniflare do wrangler
  4.173.1 — `npm audit` no worker acusa 3 high na main. Solução:
  `"overrides": { "ws": "8.23.4" }` em `worker/package.json` (exato) +
  lock regenerado (só a entrada do `ws` muda). `npm ls ws` mostra
  `ws@8.23.4 overridden`; audit 0. **Remover quando** o miniflare do
  wrangler fixar `ws >= 8.23.4` nativamente (conferir `npm ls ws`
  em `worker/`); a trava em `test/dependencias.test.mjs` (b/c) exige
  o override exato e a versão mínima 8.23.4. O item abaixo (remoção de
  2026-12-11) está superado por este.
- **Override do `ws` REMOVIDO (2026-12-11)**: o miniflare do wrangler
  4.171.0 (5.20261201.0-beta) pina `ws` 8.23.1, que corrige o advisory
  high GHSA-37g9-w4hg-h9qr sem override. `worker/package.json` não tem
  mais `overrides`; `npm ls ws` em `worker/` mostra `ws@8.23.1` sem
  `overridden`. A trava em `test/dependencias.test.mjs` passou a provar
  que NÃO há override e que o ws do lock vem da dependência exata do
  miniflare (junto com a faixa do `cross-spawn` da raiz,
  GHSA-ghv9-86vm-4v8m).
- **Dependências e Actions atualizadas em lote (2026-12-07, 11 PRs do
  Dependabot consolidados)**: raiz (vitest ^5.1.2, eslint ^10.16.0,
  sharp ^0.35.6, stylelint ^18.2.0, @neondatabase/serverless ^1.2.2) e
  worker (@neondatabase/serverless ^1.2.2, wrangler ^4.170.0).
  **Locks gerados com `npm install --before=2026-12-02T23:59:59Z`** —
  política de idade mínima de versões: nenhuma versão publicada no dia
  entra no lock (a cadeia do wrangler sem teto resolve versões do dia,
  risco de supply chain no `deploy-worker`, que roda `npm ci` +
  `wrangler deploy` com token da Cloudflare). Actions
  fixadas por SHA: `setup-node` v7.2.0, `configure-pages` v6.0.0,
  `upload-pages-artifact` v5.0.0, `deploy-pages` v5.0.1 — **o deploy do
  site usa agora actions com runtime node24**; se um workflow falhar
  após o merge, conferir incompatibilidade de runtime nas actions de
  Pages antes de suspeitar do código.
- **Política do Dependabot no `.github/dependabot.yml`** (2026-12-07,
  corrigida em 2026-12-08): cooldown `default-days: 7` e
  `semver-major-days: 14` nas entradas **npm** (/ e /worker);
  na entrada **github-actions** o cooldown tem SÓ `default-days: 7`
  (os parâmetros semver-* só valem para ecossistemas com SemVer — o
  Dependabot recusou `semver-major-days` em github-actions no merge do
  PR 58). Minor/patch agrupados em um PR (grupos
  `npm-raiz-minor-patch`, `npm-worker-minor-patch`,
  `actions-minor-patch`); majors ficam FORA dos grupos (um PR por
  major). O cooldown vale só para **version updates** — security
  updates continuam imediatos (default do GitHub: cooldown de 3 dias
  também só version updates). Trava: `test/dependabot.test.mjs`.
  **Lição**: depois de QUALQUER mudança no dependabot.yml, conferir
  Insights → Dependency graph → Dependabot — o validador do Dependabot
  só roda depois do merge (nossos testes de regex/parser não pegam
  regras por ecossistema).
  Ressalva: o lock do lote acima foi gerado com
  `npm install --before=2026-12-02T23:59:59Z`; ao aceitar PRs do
  Dependabot daqui em diante, o cooldown de 7 dias substitui essa
  política manual.
- 163 de 364 jogos sem `engine` preenchida (contados do
  `data/games.json` em 2026-11-26; aguardando lista). O rascunho
  `engine-faltando.txt` (na raiz, versionado) está
  desatualizado — regenerar a partir do `data/games.json` quando a
  lista for feita; não apagar, é material do dono.
- 4 capas custom por screenshot (ids 14, 15, 49, 152).
- Rotação de `ADMIN_PASSWORD`/`SESSION_SECRET`: **sem força de pendência**
  (decisão do dono: projeto pessoal, sem dados sensíveis no banco). É só
  pedir em qualquer sessão que o fluxo do wrangler é guiado.
- **Settings do GitHub a aplicar pelo dono** (auditoria de 2026-11-23):
  Dependabot security updates ligado ✅; Dependabot alerts ✅; malware
  alerts ligado ✅; "conversas resolvidas" na ruleset ✅; private
  vulnerability reporting ✅; CodeQL com set-up default ligado ✅
  (primeiro scan em 2026-11-23: **0 alertas**; virar check obrigatório
  na ruleset só após ~2 semanas observando o ruído); **Source do Pages
  = "GitHub Actions"**: pendência **resolvida** — `build_type=workflow`
  confirmado via `gh api` em 2026-11-25; a publicação é pelo workflow
  `deploy-pages.yml` (run verde comprovando: [45315958242](https://github.com/EduardoSFragoso/lista-de-jogos/actions/runs/45315958242)).
- Hook local de pre-commit com gitleaks (comando no
  `docs/configuracao-repositorio.md`); o histórico foi varrido na
  auditoria de 2026-11-25 — 78 commits (eram os existentes até então;
  hoje são 96) por regex, sem gitleaks, sem refs de PR — limpo — e
  `npm audit` está zerado.
- Rate limit do login é best effort em memória de isolate; se virar
  problema real, migrar para Cloudflare KV/DO (hoje seria YAGNI).
- Restore point-in-time do Neon (plano free tem janela limitada): usar
  apenas quando o banco tiver dados reais/valiosos; hoje o seed do repo
  reconstrói tudo menos rating/review.
- **Backup das notas**: `tools/backup-notas.mjs` + workflow
  `backup-notas.yml` (domingo 06:17 UTC) grava `notas.json` na branch
  `backup-notas` — rating/review existem só no Neon (plano free: 6 h de
  point-in-time, 0 snapshots). Guarda de perda (> 3 notas a menos não
  grava), liberável com input `aceitar_perda` (env
  `BACKUP_ACEITAR_PERDA=1`); arquivo sem timestamp para não gerar
  commit à toa. A branch `backup-notas` não tem ruleset (confirmado
  em 2026-11-25 via `gh api rules/branches/backup-notas` → `[]`).
  O push da branch de backup usa `GH_TOKEN: github.token` como
  extraheader por `-c` (a credencial do checkout não vale no clone
  separado `publicar/`; sem persistir em .git/config nem na URL).
- **Restauração das notas**: `tools/restore-notas.mjs` +
  `test/restore-notas.test.mjs`. O teste real numa branch descartável
  do Neon foi feito com sucesso (nov/2026). Uso:
  `DATABASE_URL="postgresql://..." node tools/restore-notas.mjs
--arquivo notas.json [--aplicar --confirmo-host <rótulo>] [--sobrescrever]`.
  Contratos que não podem quebrar: DRY-RUN é o padrão (sem `--aplicar`
  nada é escrito); `--aplicar` exige `--confirmo-host` igual ao
  primeiro rótulo do host da `DATABASE_URL` (ex.: `ep-xxxx`); por
  padrão só preenche linhas com rating E review vazios, pulando
  conflitos (listados; `--sobrescrever` os grava); a gravação é UMA
  única consulta `update ... from (values ...)` (tudo ou nada, já que
  o driver 1.x não faz multi-statement); a saída nunca mostra a URL,
  a senha nem o host completo — só o primeiro rótulo. O driver
  `@neondatabase/serverless` 1.x NÃO aceita `db("SQL", params)`: use
  `db.query(...)` (testes + teste com o driver real cobrem isso).

## Como continuar o trabalho

- **Uma IA implementa, outra audita**: quem implementa não audita o
  próprio PR. Quem audita procura erros, duplicação e simplificação
  possível, e verifica as provas.
- **Um PR por vez**, com os testes escritos ANTES do código quando o
  PR muda comportamento: os testes novos devem **falhar no código
  antigo** (mostrar a saída vermelha antes de implementar).
- **Prova por mutação em cópia descartável** — nunca na branch do PR:
  `git worktree add --detach ../lista_jogos-mut <branch>`, linkar o
  `node_modules` (no Windows, junction com `fs.symlinkSync(...,
'junction')`), aplicar a mutação, rodar o teste e mostrar qual ficou
  vermelho; `git checkout -- <arquivo>` entre mutações; remover a
  junction **com cuidado** antes do `git worktree remove --force` +
  `git worktree prune` — `fs.rmSync(junction, { recursive: true })`
  ATRAVESSA o junction no Windows/Node 24 e apaga o `node_modules`
  real (aconteceu no PR 11; recuperado com `npm ci`). Remoção segura:
  `fs.rmdirSync(caminho)` ou `cmd /c rmdir`. Um teste novo só prova
  algo se matar a mutação.
- **Postgres em memória com PGlite** para provar SQL sem rede:
  `npm i --no-save @electric-sql/pglite` e rodar o `schema.sql` real —
  **nunca versionar** (`--no-save` e conferir o `git diff` antes do
  commit).
- Commits em português, assunto até 70 caracteres, detalhes no corpo;
  nada de push na `main` (ruleset: PR obrigatório, rebase only).
- **Nada destrutivo sem confirmação explícita** do dono (DROP, delete
  sem WHERE, apagar secrets/branches, trocar `ALLOWED_ORIGIN`).
- **Migração de banco primeiro em branch do Neon**, nunca direto na
  produção; confirmar que existe backup ou ponto de restauração.
