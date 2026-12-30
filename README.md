# Vereda

Herramienta local para revisar PRs de GitHub como un tour guiado: genera una guía con un agente CLI (OpenCode), la recorre sincronizada con el diff, marca bloques como vistos y envía comentarios como una review atómica. Tu progreso vive en IndexedDB; el servidor no guarda estado.

El plan de desarrollo completo está en [PLAN.md](./PLAN.md) (el documento lo llama `pr-tour` como nombre provisional; el paquete y el CLI se llaman `vereda`).

## Estado

Fase 0 — Fundaciones:

- SPA Nuxt 4 (`ssr: false`) + Nuxt UI v4, Pinia y Nuxt Color Mode.
- Layout con sidebar de PRs, panel principal con pestañas y estado de preflight (`gh`, `git`, `opencode`, Node).
- `bin/vereda.mjs` con flags (`--port`, `--no-open`, `--agent`, `--model`, `--version`), comprobación de puerto, preflight y arranque de `.output`.
- `server/utils/`: `runCli` (argumentos en array, `shell: false`, entorno filtrado sin tokens), `gh`, `git`, `opencode`, `preflight`.
- `shared/schema.ts` (Zod) con `Guide`, `Stop`, extractos, `tests[]` y `flow?`.
- Vitest (unit + API con `@nuxt/test-utils`), Playwright y CI.

La lista real de PRs, el diff y las pestañas con contenido llegan en la fase 1. Con `pnpm dev` puedes ver el layout con datos de ejemplo (botón en la sidebar o `/?fixtures`).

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
