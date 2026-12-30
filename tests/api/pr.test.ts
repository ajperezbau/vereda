import { afterAll, describe, expect, it } from 'vitest'
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { $fetch, setup } from '@nuxt/test-utils/e2e'
import { guideSchema, prDetailSchema, prListResultSchema } from '../../shared/schema'
import { createPrFixtureRepo } from '../helpers/fixture-repo'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// El fixture se crea ANTES de setup(): el servidor hereda PATH y VEREDA_CACHE_DIR.
const temp = await mkdtemp(join(tmpdir(), 'vereda-api-pr-'))
const previousPath = process.env.PATH
const previousCache = process.env.VEREDA_CACHE_DIR
process.env.VEREDA_CACHE_DIR = join(temp, 'cache')

const fixture = await createPrFixtureRepo(128, { seedCacheRepo: 'acme/demo', includeTest: true })

const stubDir = join(temp, 'bin')
await mkdir(stubDir, { recursive: true })

const prListJson = JSON.stringify([{
  number: 128,
  title: 'Cachear diffs por headSha',
  repository: { nameWithOwner: 'acme/demo' },
  author: { login: 'lucia-m' },
  isDraft: false,
  updatedAt: '2026-12-29T18:42:00Z',
  url: 'https://github.com/acme/demo/pull/128'
}])

const prViewJson = JSON.stringify({
  number: 128,
  title: 'Cachear diffs por headSha',
  author: { login: 'lucia-m', name: 'Lucía M.' },
  headRefName: 'feature',
  baseRefName: 'main',
  isDraft: false,
  state: 'OPEN',
  additions: 2,
  deletions: 0,
  changedFiles: 2,
  updatedAt: '2026-12-29T18:42:00Z',
  url: 'https://github.com/acme/demo/pull/128',
  baseRefOid: fixture.baseSha,
  headRefOid: fixture.headSha,
  body: 'Una descripción',
  reviewDecision: '',
  statusCheckRollup: [
    { __typename: 'CheckRun', name: 'CI', workflowName: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'https://example.com/ci' },
    { __typename: 'StatusContext', context: 'lint', state: 'PENDING', targetUrl: 'https://example.com/lint', description: 'en cola' }
  ],
  commits: [
    { oid: fixture.headSha, messageHeadline: 'feat: cache', messageBody: '', authoredDate: '2026-12-29T18:00:00Z', authors: [{ login: 'lucia-m', name: 'Lucía M.' }] }
  ]
})

const threadsJson = JSON.stringify({
  data: {
    repository: {
      pullRequest: {
        reviewThreads: {
          nodes: [{
            id: 'PRRT_1',
            isResolved: false,
            isOutdated: false,
            path: 'README.md',
            line: 2,
            originalLine: 2,
            startLine: null,
            diffSide: 'RIGHT',
            comments: {
              nodes: [{
                id: 'PRRC_1',
                databaseId: 555,
                author: { login: 'tomas-dev' },
                body: '¿Este cambio es intencional?',
                createdAt: '2026-12-29T19:00:00Z',
                url: 'https://github.com/acme/demo/pull/128#discussion_r555'
              }]
            }
          }]
        }
      }
    }
  }
})

const ghStub = `#!/bin/sh
ARGS="$*"
case "$ARGS" in
  *"search prs"*)
    cat <<'JSON'
${prListJson}
JSON
    exit 0 ;;
  *"pr view"*)
    case "$ARGS" in
      *acme/missing*)
        echo "GraphQL: Could not resolve to a PullRequest with the number of 999." >&2
        exit 1 ;;
    esac
    cat <<'JSON'
${prViewJson}
JSON
    exit 0 ;;
  *"api graphql"*)
    cat <<'JSON'
${threadsJson}
JSON
    exit 0 ;;
  *)
    echo "stub gh: unexpected args: $ARGS" >&2
    exit 1 ;;
esac
`

const ghPath = join(stubDir, 'gh')
await writeFile(ghPath, ghStub)
await chmod(ghPath, 0o755)
const guidePayload = {
  title: 'Guía de prueba',
  summary: 'Resumen de la prueba.',
  stops: [{
    id: 'readme-cambio',
    title: 'Cambio en README',
    summary: 'Se añade una línea al README.',
    attention: 'Comprueba el salto de línea final.',
    excerpts: [{ path: 'README.md', side: 'new', start: 1, end: 2, caption: 'Línea añadida' }],
    files: ['new.ts'],
    notes: [{ body: 'El archivo nuevo es auxiliar.', path: 'new.ts', side: 'new', line: 1 }],
    questions: ['¿Hace falta documentar el nuevo archivo?'],
    tests: [{
      path: 'tests/unit/new.test.ts',
      side: 'new',
      start: 1,
      end: 4,
      caption: 'Comprueba que new exporta x',
      forExcerpt: 0
    }]
  }]
}

const guidePayloadOmitTests = {
  title: 'Guía sin tests del agente',
  summary: 'Resumen.',
  stops: [{
    id: 'new-archivo',
    title: 'Archivo nuevo',
    summary: 'Se añade new.ts.',
    excerpts: [{ path: 'new.ts', side: 'new', start: 1, end: 1, caption: 'Exporta x.' }],
    files: ['README.md']
  }]
}

const ocCounterFile = join(temp, 'oc-count')
const ocMarkerFile = join(temp, 'oc-marker.log')
const ocFailFirstFlag = join(temp, 'oc-fail-first')
const ocFailAllFlag = join(temp, 'oc-fail-all')
const ocOmitTestsFlag = join(temp, 'oc-omit-tests')

const invalidEventLine = JSON.stringify({
  type: 'text',
  timestamp: 1,
  sessionID: 'ses_test',
  part: { type: 'text', text: 'esto no es una guía' }
})
const omitTestsEventLines = [
  JSON.stringify({ type: 'step_start', timestamp: 1, sessionID: 'ses_test', part: { type: 'step-start' } }),
  JSON.stringify({
    type: 'text',
    timestamp: 3,
    sessionID: 'ses_test',
    part: { type: 'text', text: JSON.stringify(guidePayloadOmitTests) }
  }),
  JSON.stringify({ type: 'step_finish', timestamp: 4, sessionID: 'ses_test', part: { type: 'step-finish', reason: 'stop' } })
].join('\n')

const validEventLines = [
  JSON.stringify({ type: 'step_start', timestamp: 1, sessionID: 'ses_test', part: { type: 'step-start' } }),
  JSON.stringify({
    type: 'tool_use',
    timestamp: 2,
    sessionID: 'ses_test',
    part: { type: 'tool', tool: 'read', state: { status: 'completed', title: 'read', input: { path: 'README.md' } } }
  }),
  JSON.stringify({
    type: 'text',
    timestamp: 3,
    sessionID: 'ses_test',
    part: { type: 'text', text: JSON.stringify(guidePayload) }
  }),
  JSON.stringify({ type: 'step_finish', timestamp: 4, sessionID: 'ses_test', part: { type: 'step-finish', reason: 'stop' } })
].join('\n')

const opencodeStub = `#!/bin/sh
COUNTER="${ocCounterFile}"
MARKER="${ocMarkerFile}"
FAIL_FIRST="${ocFailFirstFlag}"
FAIL_ALL="${ocFailAllFlag}"
OMIT_TESTS="${ocOmitTestsFlag}"
n=0
[ -f "$COUNTER" ] && n=$(cat "$COUNTER")
n=$((n + 1))
echo "$n" > "$COUNTER"
{ echo "PWD $(pwd)"; echo "PRTOUR $(ls .pr-tour 2>/dev/null | tr '\\n' ' ')"; } >> "$MARKER"
if [ -f "$FAIL_ALL" ] || { [ -f "$FAIL_FIRST" ] && [ "$n" -eq 1 ]; }; then
  cat <<'STUBEOF'
${invalidEventLine}
STUBEOF
  exit 0
fi
if [ -f "$OMIT_TESTS" ]; then
  cat <<'STUBEOF'
${omitTestsEventLines}
STUBEOF
  exit 0
fi
cat <<'STUBEOF'
${validEventLines}
STUBEOF
`
const opencodePath = join(stubDir, 'opencode')
await writeFile(opencodePath, opencodeStub)
await chmod(opencodePath, 0o755)

function parseSse(raw: string): Array<Record<string, unknown>> {
  return raw
    .split('\n\n')
    .map(block => block
      .split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trim())
      .join('\n'))
    .filter(Boolean)
    .map(payload => JSON.parse(payload) as Record<string, unknown>)
}

process.env.PATH = `${stubDir}:${previousPath}`

await setup({ rootDir, server: true, build: true })

afterAll(async () => {
  process.env.PATH = previousPath
  if (previousCache === undefined) delete process.env.VEREDA_CACHE_DIR
  else process.env.VEREDA_CACHE_DIR = previousCache
  await fixture.cleanup()
  await rm(temp, { recursive: true, force: true })
})

describe('GET /api/prs', () => {
  it('lista las PRs pendientes usando gh search', async () => {
    const res = await $fetch('/api/prs')
    const parsed = prListResultSchema.parse(res)
    expect(parsed.prs).toHaveLength(1)
    expect(parsed.prs[0]).toMatchObject({
      number: 128,
      repo: 'acme/demo',
      title: 'Cachear diffs por headSha',
      reviewRequested: true,
      additions: 0
    })
  })
})

describe('GET /api/pr/[number]', () => {
  it('devuelve metadatos, diff, hilos, checks y commits', async () => {
    const res = await $fetch('/api/pr/128', { query: { repo: 'acme/demo' } })
    const detail = prDetailSchema.parse(res)

    expect(detail.headSha).toBe(fixture.headSha)
    expect(detail.baseSha).toBe(fixture.baseSha)
    expect(detail.pr).toMatchObject({
      number: 128,
      repo: 'acme/demo',
      state: 'OPEN',
      body: 'Una descripción',
      author: { login: 'lucia-m', name: 'Lucía M.' }
    })
    expect(detail.diff.files.map(f => [f.path, f.status])).toEqual([
      ['README.md', 'modified'],
      ['new.ts', 'added'],
      ['tests/unit/new.test.ts', 'added']
    ])
    expect(detail.diff.additions).toBe(6)
    expect(detail.diff.deletions).toBe(0)

    expect(detail.threads).toHaveLength(1)
    expect(detail.threads[0]).toMatchObject({
      id: 'PRRT_1',
      path: 'README.md',
      line: 2,
      side: 'RIGHT',
      isResolved: false
    })
    expect(detail.threads[0]!.comments[0]).toMatchObject({
      databaseId: 555,
      author: { login: 'tomas-dev' }
    })

    expect(detail.checks).toEqual([
      { name: 'CI', status: 'success', url: 'https://example.com/ci', workflow: 'ci' },
      { name: 'lint', status: 'pending', url: 'https://example.com/lint', description: 'en cola' }
    ])
    expect(detail.commits).toHaveLength(1)
    expect(detail.commits[0]).toMatchObject({ oid: fixture.headSha, authorLogin: 'lucia-m' })
  })

  it('valida repo y número', async () => {
    const error = await $fetch('/api/pr/abc', { query: { repo: 'acme/demo' } }).catch(e => e)
    expect(error.statusCode).toBe(400)

    const missingRepo = await $fetch('/api/pr/128').catch(e => e)
    expect(missingRepo.statusCode).toBe(400)
  })

  it('mapea errores de gh a HTTP con código', async () => {
    const error = await $fetch('/api/pr/999', { query: { repo: 'acme/missing' } }).catch(e => e)
    expect(error.statusCode).toBe(404)
    expect(error.data?.data?.code).toBe('not-found')
  })
})

describe('POST /api/pr/[number]/guide', () => {
  it('emite fases/progreso y una guía normalizada, escribe .pr-tour y limpia el worktree', async () => {
    await writeFile(ocCounterFile, '0')
    await rm(ocMarkerFile, { force: true })

    const raw = await $fetch<string>('/api/pr/128/guide', {
      method: 'POST',
      query: { repo: 'acme/demo' },
      body: {},
      responseType: 'text'
    })
    const events = parseSse(raw)

    expect(events.some(event => event.type === 'phase' && event.phase === 'preparing')).toBe(true)
    expect(events.some(event => event.type === 'phase' && event.phase === 'running')).toBe(true)
    expect(events.some(event => event.type === 'progress' && String(event.message).includes('Herramienta read'))).toBe(true)

    const guideEvent = events.find(event => event.type === 'guide')
    expect(guideEvent).toBeDefined()
    const guide = guideSchema.parse(guideEvent!.guide)
    expect(guide.headSha).toBe(fixture.headSha)
    expect(guide.title).toBe('Guía de prueba')
    expect(guide.stops).toHaveLength(1)
    expect(guide.stops[0]).toMatchObject({
      id: 'readme-cambio',
      files: ['new.ts'],
      notes: [{ body: 'El archivo nuevo es auxiliar.', path: 'new.ts', side: 'new', line: 1 }],
      questions: ['¿Hace falta documentar el nuevo archivo?']
    })
    expect(guide.stops[0]!.excerpts[0]).toMatchObject({ path: 'README.md', side: 'new', start: 1, end: 2 })
    expect(guide.stops[0]!.tests).toEqual([{
      path: 'tests/unit/new.test.ts',
      side: 'new',
      start: 1,
      end: 4,
      caption: 'Comprueba que new exporta x',
      forExcerpt: 0,
      source: 'agent'
    }])
    expect(events.at(-1)).toMatchObject({ type: 'phase', phase: 'done' })

    // El stub de opencode corrió dentro de un worktree temporal con .pr-tour escrito
    const marker = await readFile(ocMarkerFile, 'utf8')
    expect(marker).toContain('PWD ')
    expect(marker).toContain('worktrees')
    expect(marker).toContain('context.md')
    expect(marker).toContain('diff.patch')
    expect(marker).toContain('prompt.md')

    // El worktree temporal se elimina al terminar
    const workRoot = join(process.env.VEREDA_CACHE_DIR!, 'worktrees')
    const leftovers = existsSync(workRoot) ? await readdir(workRoot) : []
    expect(leftovers).toEqual([])
  })

  it('reintenta una vez si la primera salida no es válida', async () => {
    await writeFile(ocCounterFile, '0')
    await rm(ocMarkerFile, { force: true })
    await writeFile(ocFailFirstFlag, '1')

    try {
      const raw = await $fetch<string>('/api/pr/128/guide', {
        method: 'POST',
        query: { repo: 'acme/demo' },
        body: {},
        responseType: 'text'
      })
      const events = parseSse(raw)
      expect(events.some(event => event.type === 'progress' && String(event.message).includes('reintentando'))).toBe(true)
      const guideEvent = events.find(event => event.type === 'guide')
      expect(guideEvent).toBeDefined()
      guideSchema.parse(guideEvent!.guide)

      const marker = await readFile(ocMarkerFile, 'utf8')
      expect(marker).toContain('prompt.retry.md')
    } finally {
      await rm(ocFailFirstFlag, { force: true })
    }
  })

  it('rellena tests por heurísticos (imports) cuando el agente los omite', async () => {
    await writeFile(ocCounterFile, '0')
    await writeFile(ocOmitTestsFlag, '1')
    try {
      const raw = await $fetch<string>('/api/pr/128/guide', {
        method: 'POST',
        query: { repo: 'acme/demo' },
        body: {},
        responseType: 'text'
      })
      const events = parseSse(raw)
      const guideEvent = events.find(event => event.type === 'guide')
      expect(guideEvent).toBeDefined()
      const guide = guideSchema.parse(guideEvent!.guide)

      expect(guide.title).toBe('Guía sin tests del agente')
      expect(guide.stops[0]!.excerpts[0]).toMatchObject({ path: 'new.ts', side: 'new', start: 1, end: 1 })
      expect(guide.stops[0]!.tests).toHaveLength(1)
      expect(guide.stops[0]!.tests[0]).toMatchObject({
        path: 'tests/unit/new.test.ts',
        side: 'new',
        start: 1,
        end: 4,
        forExcerpt: 0,
        source: 'import'
      })
      expect(guide.stops[0]!.tests[0]!.caption).toContain('importa')
    } finally {
      await rm(ocOmitTestsFlag, { force: true })
    }
  })

  it('emite error con código si la guía no es válida tras el reintento', async () => {
    await writeFile(ocCounterFile, '0')
    await writeFile(ocFailAllFlag, '1')
    try {
      const raw = await $fetch<string>('/api/pr/128/guide', {
        method: 'POST',
        query: { repo: 'acme/demo' },
        body: {},
        responseType: 'text'
      })
      const events = parseSse(raw)
      const errorEvent = events.find(event => event.type === 'error')
      expect(errorEvent).toMatchObject({ type: 'error', code: 'guide-invalid' })
      expect(String(errorEvent!.message).length).toBeGreaterThan(0)
    } finally {
      await rm(ocFailAllFlag, { force: true })
    }
  })
})
