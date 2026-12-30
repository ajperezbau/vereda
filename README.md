# Vereda

Herramienta local para revisar PRs de GitHub como un tour guiado: genera una guía con un agente CLI (OpenCode), la recorre sincronizada con el diff, marca bloques como vistos y envía comentarios como una review atómica. Tu progreso vive en IndexedDB; el servidor no guarda estado.

El plan de desarrollo completo está en [PLAN.md](./PLAN.md) (el documento lo llama `pr-tour` como nombre provisional; el paquete y el CLI se llaman `vereda`).

## Estado

Fases 0 y 1 completadas:

- SPA Nuxt 4 (`ssr: false`) + Nuxt UI v4, Pinia y Nuxt Color Mode.
- Sidebar con PRs pendientes de review (`gh search prs --review-requested=@me`) y apertura por URL o `owner/repo#n`.
- Página de PR (`/pr/<n>?repo=owner/name`): cabecera con estado, autor, ramas, checks y commits; pestañas Guía / Archivos / Conversación.
- Pestaña Archivos: árbol de archivos, diff renderizado (añadidos, borrados, renombrados, binarios) e hilos de review existentes en solo lectura anclados a su línea. Parser y renderer de diff propios en Vue (sin dependencia de `@pierre/diffs`).
- API: `GET /api/prs` y `GET /api/pr/<n>?repo=owner/name` (metadatos de `gh`, hilos vía GraphQL, checks, commits y diff con `git`).
- `git`: clon bare en caché (`--filter=blob:none`), fetch de `refs/pull/N/head`, `merge-base` y worktrees temporales con barrido de huérfanos al arrancar.
- `bin/vereda.mjs` con flags (`--port`, `--no-open`, `--agent`, `--model`, `--version`), comprobación de puerto, preflight y arranque de `.output`.
- `server/utils/`: `runCli` (argumentos en array, `shell: false`, entorno filtrado sin tokens), `gh`, `git`, `opencode`, `preflight`.
- `shared/schema.ts` (Zod) con `Guide`, `Stop`, extractos, `tests[]`, `flow?`, diff, hilos, checks y detalle de PR.
- Vitest (unit + API con `@nuxt/test-utils` + componente), Playwright y CI.

La guía con OpenCode y el tour con teclado llegan en la fase 2.

## Requisitos

- Node ≥ 22.13 (recomendado 24)
- `git`
- `gh` autenticado (`gh auth login`)
- `opencode` 2.x (para generar guías)

## Desarrollo

```bash
pnpm install
pnpm dev            # http://localhost:4317
pnpm lint
pnpm typecheck
pnpm test           # unit + API
pnpm test:e2e       # Playwright (construye y arranca la app en 4317)
```

## Uso local (build)

```bash
pnpm build
node bin/vereda.mjs --no-open   # http://localhost:4317
node bin/vereda.mjs --version
```
