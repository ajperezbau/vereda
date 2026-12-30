# Plan de desarrollo — herramienta de review de PRs (nombre provisional: `pr-tour`)

> Herramienta local para revisar PRs de GitHub: genera una guía con un agente CLI (OpenCode primero; Cursor después),
> la recorre como un tour sincronizado con un diagrama de flujos, permite marcar líneas/bloques como
> vistos y enviar comentarios/review a GitHub.

## 1. Objetivo y alcance

**MVP (lo que tiene que funcionar para considerar esto útil):**

1. `npx pr-tour` arranca un servidor local en `http://localhost:4317` y abre la SPA.
2. Lista mis PRs pendientes de review (vía `gh`) y abre una PR con su diff renderizado.
3. Genera una guía con `opencode` (paradas ordenadas, extractos con diff, notas y preguntas).
4. Recorro la guía con teclado (flechas / `J`-`K`), con el diff al lado, y retomo donde lo dejé.
5. Junto a cada extracto de código veo los diffs de los tests de la PR que lo cubren (fase 2b).
6. Marco hunks/líneas como vistos; cuando todo un archivo está visto, se marca `Viewed` en GitHub.
7. Acumulo comentarios por línea/rango en local y los envío como una review atómica a GitHub.
8. Todo el estado de progreso vive en IndexedDB; el servidor no guarda estado.

**No entra en el MVP (backlog, fase 7):** imágenes en comentarios, tests existentes que no cambian
en la PR y cobertura real, más harnesses que OpenCode (Cursor, Claude, Codex…), diagrama de flujos (fase 6, justo después del
MVP), binario único, Docker, multiusuario/hosted, forges distintos de GitHub, edición/borrado de
comentarios ya publicados.

**Criterio de éxito personal:** revisar una PR real de principio a fin sin abrir GitHub en el
navegador más que para comprobar que la review y el `Viewed` han quedado bien.

## 2. Decisiones técnicas

| Pieza | Decisión |
|---|---|
| Framework | Nuxt 4 (`ssr: false`) + Nuxt UI v4; Nitro `node-server` solo para API |
| Estado cliente | Pinia + IndexedDB (`idb` o Dexie); `localStorage` solo para preferencias |
| Datos GitHub | `gh` CLI (`execa`, `shell: false`) para leer y escribir; GraphQL para `markFileAsViewed` y `reviewThreads` |
| Diff y checkout | Clon bare en caché + `git fetch origin refs/pull/N/head` + `git worktree add --detach` temporal; diff `merge-base...head` |
| Agente | **OpenCode primero**: `opencode run --format json --archived --standalone` en el worktree temporal, con la sesión/config del usuario y permisos de solo lectura (lectura permitida; edición, shell y red denegados; nunca `--auto`); prompt/diff/context en `.pr-tour/`. **Cursor después**, por la misma interfaz `Harness` (`cursor-agent --print --mode ask`, entorno filtrado, nunca `GH_TOKEN`) |
| Validación | Zod (`shared/schema.ts`) para la guía; normalización contra el diff real |
| Tests junto al código | El agente asocia tests cambiados de la PR a cada parada (`tests[]`); el servidor añade candidatos por convención de nombres e imports como red |
| Diff UI | `@pierre/diffs` (núcleo vanilla envuelto en componente Vue) o Monaco/CodeMirror si da problemas |
| Diagrama | `@vue-flow/core` + `dagre` (fase 6) |
| Teclado | `@vueuse/core` (`onKeyStroke`, `useEventListener`) |
| Distribución | Paquete npm con `bin/pr-tour.mjs` + `.output/` de Nuxt; `npx pr-tour@latest`; release por tag |
| Tests | Vitest + `@nuxt/test-utils` + stubs de `gh`/`opencode` en `PATH` + Playwright (Chromium) + pack test |
| Node | ≥ 22.13; ESM; sin dependencias nativas (SQLite no hace falta) |

**Convenciones que hay que respetar desde el día 1:**

- El servidor no escribe estado de usuario: solo temporales + caché desechable.
- `gh`, `git` y el agente se invocan siempre con argumentos en array, nunca con shell interpolado.
- El agente nunca recibe tokens de GitHub ni puede publicar nada por sí mismo.
- Nada se publica en GitHub sin confirmación explícita en la UI.
- El origen es fijo (`http://localhost:4317`); si el puerto está ocupado, error claro (o `--port`
  con aviso de que el estado es otro).

## 3. Fases

Estimaciones en **días efectivos** (1 día = ~6 h de foco). A tiempo parcial, multiplicar por 1,5–2.

### Fase 0 — Fundaciones (1–2 días)

- [x] Scaffold Nuxt 4 + Nuxt UI v4 (`ssr: false`, preset `node-server`), Pinia, ESLint, Vitest, Playwright.
- [x] Layout de app: sidebar de PRs + panel principal con tabs; tema claro/oscuro; `UKbd`, toasts.
- [x] `bin/pr-tour.mjs`: flags (`--port`, `--no-open`, `--agent`, `--model`, `--version`), preflight
      (`gh --version`, `gh auth status`, detectar `opencode` y su sesión), abrir navegador, lanzar `.output`.
- [x] `server/utils/`: `runCli`, `gh.ts`, `git.ts`, estructura de `shared/schema.ts` (Zod).
- [x] Config de tests: Vitest (unit), `@nuxt/test-utils` (API), Playwright esqueleto, CI mínimo.

**Hecho cuando:** `node bin/pr-tour.mjs --no-open` sirve la SPA en 4317 y muestra OK/error del preflight.

### Fase 1 — Leer la PR y pintar el diff (3–4 días)

- [x] `gh.ts`: wrapper con mapeo de errores (no autenticado, rate limit, 404) y timeout.
- [x] `GET /api/prs`: `gh pr list --search "review-requested:@me"` + abrir por URL/número pegado.
- [x] `GET /api/pr/[n]`: `gh pr view --json …` + GraphQL `reviewThreads` + checks + commits.
- [x] `git.ts`: clon bare en caché (`--filter=blob:none`), fetch de `refs/pull/N/head`, worktree
      temporal, `merge-base`, diff unificado; limpieza de worktree y barrido de huérfanos al arrancar.
- [x] Parseo del diff (archivos, hunks, líneas old/new, binarios, renombrados, borrados).
- [x] UI: lista de PRs; página de PR con cabecera (título, autor, estado, checks, ramas);
      pestaña Archivos con árbol + diff renderizado + hilos existentes en solo lectura.
- [x] Tests: unitarios de parseo y `git` con repo fixture real; API con stub de `gh`.

**Hecho cuando:** abro una PR real, veo sus archivos, el diff y los comentarios existentes, sin tocar mi worktree.

### Fase 2 — Guía con OpenCode y tour (4–5 días)

- [x] Interfaz `Harness` + `opencode.ts`: `opencode run --format json --archived --standalone`
      (servidor privado que muere con el proceso y sesiones archivadas para no ensuciar el historial),
      `--model provider/model#variant` opcional, timeout 15 min, `AbortSignal`, parseo del stream JSON
      a eventos de progreso + texto final, spawn cross-platform. Objetivo inicial: OpenCode 2.x
      (probado con v2.7); comprobar versión en el preflight y avisar si no es compatible.
- [x] Solo lectura **sin `--auto`**: reglas de permisos (permitir lectura/búsqueda; denegar edición,
      shell y red; nombres exactos a confirmar con la versión instalada) pasadas por
      `OPENCODE_CONFIG_CONTENT` o la config del agente, verificando que se fusionan con la config del
      usuario sin romper su modelo/proveedor. Test que comprueba que un prompt que intenta escribir o
      ejecutar shell no lo consigue.
- [x] `shared/schema.ts`: `Guide` con `stops[]` (title, summary, attention, excerpts, files, notes,
      questions), `tests[]` reservado para la fase 2b y `flow?` para la fase 6; `headSha`, `model`,
      `generatedAt`.
- [x] `prompt.ts`: construir prompt (inspirado en el de T3 Code, licencia MIT) pidiendo paradas
      ordenadas, cobertura de todos los archivos, extractos de 3–25 líneas dentro de un hunk, notas
      ancladas y preguntas. Escribir `.pr-tour/prompt.md`, `diff.patch`, `context.md` en el worktree.
- [x] `guide.ts`: extraer JSON, validar con Zod, **normalizar contra el diff** (rutas existentes,
      líneas dentro de hunk, rangos válidos), reintento único si no parsea, errores claros.
- [x] `POST /api/pr/[n]/guide` (SSE: fases, líneas de progreso, resultado) y borrado del worktree al acabar.
- [x] UI pestaña **Guía**: botón *Escribir guía*, estados (generando/error/lista/desactualizada por
      `headSha`), parada con resumen, aviso de atención, extractos con diff, notas, archivos “también
      en esta parada”, preguntas; rail de paradas; *abrir archivo* salta a Archivos.
- [x] Teclado: `→`/`J` y `←`/`K` (ignorado en inputs y con modificadores); persistir posición y
      paradas vistas en IndexedDB.
- [x] Tests: unitarios de prompt/validación/normalización; integración con stub de `opencode`
      (feliz, JSON inválido, timeout, exit 1, streaming); componente `GuideTour` con teclado.

**Hecho cuando:** con `opencode` real, una PR de ejemplo produce una guía válida, el tour se navega
con teclado, recargar mantiene la posición y los errores se muestran sin romper la UI.

### Fase 2b — Tests junto al código (3–5 días)

Que al mostrar un extracto de código en el tour aparezcan a su lado los diffs de los tests de la PR
que cubren esa funcionalidad. Solo tests **cambiados en esta PR** (los que no cambian no tienen diff;
van al backlog).

- [ ] Schema: `tests[]` por parada, con `forExcerpt?` para alinearlos con un extracto concreto:
      `{ path, side, start, end, caption, forExcerpt? }`. Reutilizar la validación/normalización de
      extractos (ruta en el diff, rango dentro de un hunk, dedupe con excerpts/files).
- [ ] Prompt: pedir al agente que asocie a cada parada los hunks de test de esta PR que ejercitan el
      código mostrado (nombres de test, asserts), con un caption de qué demuestran; lista vacía si no
      hay. No inventar tests ni incluir archivos que no estén en la PR.
- [ ] Heurísticos en servidor (red de seguridad sin LLM): de los archivos de test tocados en la PR,
      sacar candidatos por convención de nombres (`foo.test.ts`, `foo.spec.ts`, `__tests__/…`,
      `test_*.py`…), por imports (el test importa el módulo fuente) y por misma carpeta/paquete.
      Rellenar cuando el agente no asocie nada y etiquetar el origen (`agente` / `imports`).
- [ ] UI: por cada extracto, columna de tests a la derecha en pantallas anchas (colapsable debajo en
      estrechas): tarjeta con ruta, nombre del test si lo hay, diff renderizado, caption y enlace para
      abrirlo en Archivos/GitHub. Tecla `T` para mostrar/ocultar el panel de tests. Si no hay tests
      para ese bloque, badge informativo “Sin tests en esta PR para este bloque” (no es un error).
- [ ] Tests: unitarios de heurísticos y validación (asociación por nombre/import, rango inválido,
      dedupe); componente `GuideTestPanel`; integración con stub de `opencode` que devuelve y omite
      `tests`; E2E del toggle `T`.

**Hecho cuando:** una PR con tests en varios archivos muestra, junto a cada extracto de código, los
diffs de los tests que lo cubren (o el aviso de que no hay), funciona aunque el agente no los
devuelva (heurísticos) y cada test se puede abrir en Archivos.

### Fase 3 — Vistos por bloque y sincronización con GitHub (3–4 días)

- [ ] Modelo de bloques: hunks como bloques con hash de contenido (no de número de línea) + marcado
      individual de líneas; “archivo visto” = todas sus líneas cambiadas cubiertas.
- [ ] Estado por `repo + PR + headSha` en IndexedDB; al cambiar `headSha`, lo viejo se descarta y se
      muestra “cambios nuevos”.
- [ ] `POST /api/pr/[n]/viewed`: GraphQL `markFileAsViewed` / `unmarkFileAsViewed` con el token de `gh`.
- [ ] UI: progreso por archivo (x/y), checkbox por hunk, botón por línea, atajo de teclado, filtro
      “ocultar vistos”; al completar un archivo → llamada optimista con reintento y toast.
- [ ] Robustez de almacenamiento: `navigator.storage.persist()`, Export/Import JSON, aviso si el
      origen no es el esperado.
- [ ] Tests: hashing/anclaje, “todos vistos → markFileAsViewed” (stub), `DISMISSED` tras push, E2E
      (marcar archivo, recargar, ver persistencia).

**Hecho cuando:** marcar todos los bloques de un archivo lo deja *Viewed* en GitHub; un push nuevo
se refleja como cambios pendientes; recargar conserva el progreso.

### Fase 4 — Comentarios y review (3–4 días)

- [ ] Borradores en IndexedDB: `{path, side, line, startLine?, body}`; crear desde una línea (`+` o
      tecla `c`), rango con Shift-clic, comentario por archivo y desde extractos de la guía.
- [ ] Editor Markdown con previsualización (bloques de código incluidos), editar/eliminar borrador.
- [ ] UI: barra de pendientes (‹ › para recorrerlos), modal *Finalizar review* con resumen, veredicto
      (Comment / Approve / Request changes) y lista de comentarios.
- [ ] `POST /api/pr/[n]/review`: revalidar contra el `headSha` actual y el diff (si la PR se movió,
      bloquear y señalar los comentarios que ya no encajan); construir payload
      `{commit_id, event, body, comments[]}` (≤ 50, `side: RIGHT/LEFT`, `start_line`/`line`); enviar
      con `gh api --input -`; mapear 422/403 a mensajes claros sin perder borradores.
- [ ] Respuestas a hilos existentes (`POST …/comments/{id}/replies`) y resolver hilo (GraphQL) — mínimo
      responder; resolver si el tiempo lo permite.
- [ ] Tests: `toReviewPayload` (rangos, lados, límites), API con stub (éxito, 422, head movido), E2E
      (borrador sobrevive a recarga, review enviada con payload exacto, error conserva borradores).

**Hecho cuando:** dos comentarios (línea y rango) + veredicto se publican como una review que aparece
en GitHub con mi usuario; un fallo de red no pierde nada.

### Fase 5 — Pulido, empaquetado y publicación (3–4 días)

- [ ] `bin/pr-tour.mjs` robusto: `doctor`, `--version`, mensajes de preflight accionables, apertura de
      navegador cross-platform, manejo de señales (matar agente y limpiar worktree).
- [ ] Empaquetado npm: `files` con `dist/bin` + `.output`, `npm pack` + test de instalación en directorio
      limpio y arranque headless contra stubs; ajustar tamaño si engorda.
- [ ] Workflow de release: en tag `v*` → typecheck (`vue-tsc`), lint, Vitest, Playwright, pack test,
      `npm publish --provenance`, GitHub Release. Job extra macOS (y Windows si se quiere) para el wrapper.
- [ ] Pulido UI: estados vacíos/carga/error, ayuda de atajos (`?`), `UCommandPalette` (saltar a PR,
      archivo o parada), accesibilidad básica (foco, roles, contraste).
- [ ] Pasada de seguridad: entorno filtrado, tokens fuera de logs, limpieza de temporales, DOMPurify
      en Markdown, validación de rutas.
- [ ] Tests E2E restantes + `pnpm eval:guide` (script manual con OpenCode real sobre 2–3 PRs: esquema y
      cobertura).

**Hecho cuando:** `npx pr-tour@latest` funciona en una máquina con `gh` y `opencode` ya logueados,
la CI está verde y el tarball se instala y arranca.

### Fase 6 — Diagrama de flujos y tour sobre el diagrama (5–8 días)

- [ ] Ampliar el esquema: `flow: {nodes: [{id, label, kind, summary, paths[], stop?}], edges: [{from,
      to, label?}]}`; el prompt pide nodos por paso/símbolo/archivo y aristas de flujo de datos/control;
      validación (referencias, paths del PR) y fallback derivado del orden de paradas si el modelo no
      devuelve grafo.
- [ ] Iterar el prompt con 3–5 PRs reales; medir: grafo válido, cobertura, legibilidad, utilidad.
- [ ] UI con `@vue-flow/core` + `dagre`: nodos por tipo (UI, servicio, datos, tests, config), aristas
      etiquetadas, resaltado de la parada actual, clic en nodo → parada/archivo, minimapa, ajuste de vista.
- [ ] Layout: diagrama + parada en la misma vista (o pestaña), sincronización bidireccional
      diagrama ↔ parada ↔ diff.
- [ ] Teclado: recorrido secuencial del flujo con flechas/`J`-`K`; `Enter` abre; foco visible.
- [ ] Los tests de la fase 2b se reflejan en el diagrama: nodos de test conectados al nodo que cubren,
      o badge “N tests” en el nodo (si no hay grafo de tests, se omite).
- [ ] Tests: validación del grafo, componente de diagrama (clic → parada), E2E de navegación.

**Hecho cuando:** una PR de ejemplo muestra un diagrama fiable, se navega con teclado y ratón, y el
diagrama, la parada y el diff permanecen sincronizados; si el agente no devuelve grafo, la guía
sigue funcionando sin diagrama.

### Fase 7 — Backlog (no bloquea)

- Imágenes en comentarios (subida a `user-attachments` con token de `gh`, o alojamiento propio).
- Tests existentes que cubren la funcionalidad pero no cambian en la PR (extracto de código marcado
  “sin cambios”, no diff) y cobertura real ejecutando tests.
- Harness **Cursor** (`cursor-agent --print --mode ask`, entorno filtrado) y después Claude, Codex
  (misma interfaz `Harness`).
- Binario único (Nitro preset `bun` o `bun build --compile`) + tap de Homebrew; Docker Compose.
- Auto-backup del estado a archivo; atajos configurables; i18n (es/en).
- Hilos: responder/resolver, reacciones.
- `gc` de clones en caché (LRU) y limpieza de PRs cerradas antiguas.

## 4. Resumen de calendario

| Bloque | Días efectivos | A tiempo parcial (~3–4 h/día) |
|---|---|---|
| Fases 0–2 (base + guía) | 8–11 | ~2–3 semanas |
| Fase 2b (tests junto al código) | 3–5 | ~1 semana |
| Fases 3–4 (vistos + review) | 6–8 | ~2 semanas |
| Fase 5 (empaquetado y pulido) | 3–4 | ~1 semana |
| **MVP publicado (0–5, con 2b)** | **20–28** | **~6–7 semanas** |
| Fase 6 (diagrama) | 5–8 | ~1,5–2 semanas |
| **Completo (0–6, con 2b)** | **25–36** | **~7–9 semanas** |

Hitos enseñables por el camino: M1 “lista PRs y pinta diff” (fin de fase 1), M2 “guía con OpenCode +
tour” (fin de fase 2), M2b “tests junto al código” (fin de fase 2b), M3 “vistos sync con GitHub” (fin
de fase 3), M4 “review enviada” (fin de fase 4), M5 “`npx` publicado” (fin de fase 5), M6 “diagrama”
(fin de fase 6).

## 5. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| La guía con OpenCode sale pobre o cambian flags/permisos entre versiones | Adaptador con detección de versión y errores accionables; diff/context en archivos del worktree para que los lea; validar y reintentar; evaluar con PRs reales; Cursor como segundo harness si hace falta |
| Prompt injection desde la PR | Modo solo lectura, entorno filtrado sin `GH_TOKEN`, salida validada, nunca se publica automáticamente |
| PRs grandes / rate limits de `gh` | Diff por git, paginación, caché de la PR en IndexedDB, timeouts y mensajes claros |
| Pérdida de estado del navegador (borrado, cambio de puerto) | Puerto fijo `localhost:4317`, `storage.persist()`, Export/Import, aviso de origen |
| Comentarios rechazados porque la PR se movió | Revalidar `headSha` y diff antes de enviar; bloquear y señalar los que ya no encajan |
| Tests asociados incorrectamente por el agente | Se muestran como sugerencia validada contra el diff; heurísticos de nombres/imports como red y etiqueta del origen |
| Dependencias UI (Nuxt, `@pierre/diffs` en Vue, Vue Flow) | Versiones fijadas; envolver el diff en un componente propio; Monaco como plan B |
| Scope creep (diagrama, imágenes, más harnesses) | Fases cerradas con criterio “hecho cuando”; todo lo demás al backlog |

## 6. Decisiones abiertas antes de empezar

1. Nombre del paquete npm (comprobar disponibilidad; `pr-tour` puede estar cogido — alternativa:
   `pr-guide`, `@usuario/pr-tour`).
2. ¿El diagrama es fase 6 o se quiere desde el principio? (el esquema ya lo deja preparado).
3. Granularidad de “visto”: propuesta = hunk como bloque + líneas individuales opcionales.
4. Idioma de la UI: español primero, sin i18n hasta que haga falta.
5. Tests que cubren: solo los cambiados en la PR entran en el MVP; los existentes sin cambios y la
   cobertura real quedan en el backlog (fase 7).
6. OpenCode: se asume **OpenCode 2.x** (probado con v2.7.0) usando la sesión/config del usuario;
   `--model`/`--agent` opcionales. Cursor queda como segundo harness (fase 7), no bloquea el MVP.
