import { afterAll, describe, expect, it } from 'vitest'
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { $fetch, setup } from '@nuxt/test-utils/e2e'
import { prDetailSchema, prListResultSchema } from '../../shared/schema'
import { createPrFixtureRepo } from '../helpers/fixture-repo'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// El fixture se crea ANTES de setup(): el servidor hereda PATH y VEREDA_CACHE_DIR.
const temp = await mkdtemp(join(tmpdir(), 'vereda-api-pr-'))
const previousPath = process.env.PATH
const previousCache = process.env.VEREDA_CACHE_DIR
process.env.VEREDA_CACHE_DIR = join(temp, 'cache')

const fixture = await createPrFixtureRepo(128, { seedCacheRepo: 'acme/demo' })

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
      ['new.ts', 'added']
    ])
    expect(detail.diff.additions).toBe(2)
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
