import { describe, expect, it } from 'vitest'
import { mapPrView, mapReviewThreads, mapSearchPr, normalizeChecks, normalizeCommits } from '../../server/utils/gh'

describe('normalizeChecks', () => {
  it('normaliza CheckRun y StatusContext', () => {
    const checks = normalizeChecks([
      { __typename: 'CheckRun', name: 'CI', workflowName: 'ci', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'https://x/ci' },
      { __typename: 'CheckRun', name: 'lint', workflowName: 'ci', status: 'COMPLETED', conclusion: 'FAILURE' },
      { __typename: 'CheckRun', name: 'build', status: 'IN_PROGRESS', conclusion: null },
      { __typename: 'CheckRun', name: 'docs', status: 'COMPLETED', conclusion: 'SKIPPED' },
      { __typename: 'StatusContext', context: 'deploy', state: 'PENDING', targetUrl: 'https://x/deploy', description: 'en cola' },
      { __typename: 'StatusContext', context: 'old', state: 'ERROR', description: 'falló' }
    ])

    expect(checks).toEqual([
      { name: 'CI', status: 'success', url: 'https://x/ci', workflow: 'ci' },
      { name: 'lint', status: 'failure', workflow: 'ci' },
      { name: 'build', status: 'pending' },
      { name: 'docs', status: 'skipped' },
      { name: 'deploy', status: 'pending', url: 'https://x/deploy', description: 'en cola' },
      { name: 'old', status: 'failure', description: 'falló' }
    ])
  })

  it('ignora entradas raras y vacías', () => {
    expect(normalizeChecks(undefined)).toEqual([])
    expect(normalizeChecks([null, 42, {}, { name: 123 }])).toEqual([])
  })
})

describe('normalizeCommits', () => {
  it('compone mensaje con headline y body', () => {
    const commits = normalizeCommits([
      { oid: 'abc1234', messageHeadline: 'feat: algo', messageBody: 'detalle', authoredDate: '2026-12-29T10:00:00Z', authors: [{ login: 'ana', name: 'Ana' }] },
      { oid: 'def5678', messageHeadline: 'solo headline', authors: [] }
    ])
    expect(commits[0]).toEqual({
      oid: 'abc1234',
      message: 'feat: algo\n\ndetalle',
      authoredAt: '2026-12-29T10:00:00Z',
      authorLogin: 'ana',
      authorName: 'Ana'
    })
    expect(commits[1]?.message).toBe('solo headline')
    expect(commits[1]?.authorLogin).toBeUndefined()
  })
})

describe('mapSearchPr', () => {
  it('mapea resultados de gh search prs', () => {
    const pr = mapSearchPr({
      number: 128,
      title: 'Cachear diffs',
      repository: { nameWithOwner: 'acme/vereda' },
      author: { login: 'lucia-m' },
      isDraft: false,
      updatedAt: '2026-12-29T18:42:00Z',
      url: 'https://github.com/acme/vereda/pull/128'
    })
    expect(pr).toMatchObject({
      number: 128,
      repo: 'acme/vereda',
      title: 'Cachear diffs',
      reviewRequested: true,
      additions: 0
    })
  })

  it('deduce el repo de la URL si falta repository.nameWithOwner', () => {
    const pr = mapSearchPr({
      number: 7,
      title: 'Fix',
      url: 'https://github.com/acme/vereda/pull/7',
      author: null,
      updatedAt: '2026-12-29T18:42:00Z'
    })
    expect(pr?.repo).toBe('acme/vereda')
    expect(pr?.author.login).toBe('ghost')
  })

  it('descarta resultados incompletos', () => {
    expect(mapSearchPr({ title: 'Sin número' })).toBeNull()
  })
})

describe('mapPrView', () => {
  it('mapea metadatos y aplica defaults', () => {
    const result = mapPrView({
      number: 5,
      title: 'Título',
      author: { login: 'ana', name: 'Ana' },
      headRefName: 'feat/x',
      baseRefName: 'main',
      updatedAt: '2026-12-30T09:00:00Z',
      state: 'OPEN',
      url: 'https://github.com/acme/vereda/pull/5',
      headRefOid: 'f'.repeat(40),
      baseRefOid: 'b'.repeat(40),
      body: 'Cuerpo',
      commits: [{ oid: 'c'.repeat(40), messageHeadline: 'commit', authors: [{ login: 'ana' }] }]
    }, 'acme/vereda')

    expect(result.pr).toMatchObject({
      number: 5,
      repo: 'acme/vereda',
      author: { login: 'ana', name: 'Ana' },
      additions: 0,
      deletions: 0,
      changedFiles: 0,
      state: 'OPEN',
      body: 'Cuerpo'
    })
    expect(result.headRefOid).toBe('f'.repeat(40))
    expect(result.commits).toHaveLength(1)
  })
})

describe('mapReviewThreads', () => {
  it('mapea hilos con comentarios y autor ausente', () => {
    const threads = mapReviewThreads([
      {
        id: 'PRRT_1',
        isResolved: false,
        isOutdated: false,
        path: 'src/a.ts',
        line: 12,
        originalLine: 12,
        startLine: null,
        diffSide: 'RIGHT',
        comments: {
          nodes: [
            { id: 'PRRC_1', databaseId: 100, author: { login: 'tomas' }, body: 'hola', createdAt: '2026-12-29T19:00:00Z', url: 'https://github.com/x/y/pull/1#discussion_r100' },
            { id: 'PRRC_2', databaseId: 101, author: null, body: 'respuesta', createdAt: '2026-12-29T20:00:00Z' }
          ]
        }
      },
      { id: 'PRRT_2', path: 'src/b.ts', diffSide: 'LEFT', comments: { nodes: [] } },
      { id: '', path: 'ignored.ts' }
    ])

    expect(threads).toHaveLength(2)
    expect(threads[0]).toMatchObject({ id: 'PRRT_1', side: 'RIGHT', path: 'src/a.ts', line: 12 })
    expect(threads[0]!.comments[0]).toMatchObject({ databaseId: 100, author: { login: 'tomas' } })
    expect(threads[0]!.comments[1]!.author.login).toBe('ghost')
    expect(threads[1]).toMatchObject({ id: 'PRRT_2', side: 'LEFT', comments: [] })
  })
})
