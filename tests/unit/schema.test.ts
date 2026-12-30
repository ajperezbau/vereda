import { describe, expect, it } from 'vitest'
import { guideSchema, prSummarySchema, testRefSchema } from '../../shared/schema'

describe('guideSchema', () => {
  it('acepta una guía mínima y aplica defaults', () => {
    const guide = guideSchema.parse({
      headSha: 'abcdef1234567890',
      generatedAt: '2026-12-30T10:00:00.000Z',
      stops: [{
        id: 'stop-1',
        title: 'Punto de entrada'
      }]
    })

    expect(guide.version).toBe(1)
    expect(guide.stops).toHaveLength(1)
    expect(guide.stops[0]).toMatchObject({
      summary: '',
      excerpts: [],
      files: [],
      notes: [],
      questions: [],
      tests: []
    })
    expect(guide.flow).toBeUndefined()
  })

  it('normaliza extractos con defaults', () => {
    const guide = guideSchema.parse({
      headSha: 'abcdef1234',
      generatedAt: '2026-12-30T10:00:00.000Z',
      stops: [{
        id: 's1',
        title: 'Parada',
        excerpts: [{ path: 'app/foo.ts', start: 10, end: 20 }],
        tests: [{ path: 'tests/foo.test.ts', start: 1, end: 8, forExcerpt: 0 }],
        notes: [{ body: 'Ojo con esto', path: 'app/foo.ts', line: 12 }],
        questions: ['¿Hace falta índice?']
      }]
    })

    expect(guide.stops[0]!.excerpts[0]).toEqual({
      path: 'app/foo.ts', side: 'new', start: 10, end: 20
    })
    expect(guide.stops[0]!.tests[0]).toMatchObject({ forExcerpt: 0, side: 'new' })
  })

  it('rechaza guías sin paradas o con líneas inválidas', () => {
    expect(guideSchema.safeParse({
      headSha: 'abcdef1234',
      generatedAt: '2026-12-30T10:00:00.000Z',
      stops: []
    }).success).toBe(false)

    expect(guideSchema.safeParse({
      headSha: 'abcdef1234',
      generatedAt: '2026-12-30T10:00:00.000Z',
      stops: [{
        id: 's1',
        title: 'Parada',
        excerpts: [{ path: 'a.ts', start: 0, end: 5 }]
      }]
    }).success).toBe(false)
  })

  it('valida tests asociados a extractos', () => {
    expect(testRefSchema.parse({ path: 'a.test.ts', start: 1, end: 2, forExcerpt: 1 })).toMatchObject({
      side: 'new', forExcerpt: 1
    })
    expect(testRefSchema.safeParse({ path: '', start: 1, end: 2 }).success).toBe(false)
  })

  it('guarda flow opcional con nodos y aristas', () => {
    const guide = guideSchema.parse({
      headSha: 'abcdef1234',
      generatedAt: '2026-12-30T10:00:00.000Z',
      stops: [{ id: 's1', title: 'Parada' }],
      flow: {
        nodes: [{ id: 'n1', label: 'API', kind: 'service', stop: 0 }],
        edges: [{ from: 'n1', to: 'n1' }]
      }
    })

    expect(guide.flow?.nodes[0]?.path).toBeUndefined()
    expect(guide.flow?.nodes[0]?.paths).toEqual([])
    expect(guide.flow?.edges).toEqual([{ from: 'n1', to: 'n1' }])
  })
})

describe('prSummarySchema', () => {
  it('exige repo owner/name y defaults numéricos', () => {
    const pr = prSummarySchema.parse({
      number: 7,
      title: 'Título',
      repo: 'acme/vereda',
      author: { login: 'ana' },
      headRefName: 'feat/x',
      baseRefName: 'main',
      updatedAt: '2026-12-30T10:00:00.000Z'
    })

    expect(pr).toMatchObject({ isDraft: false, reviewRequested: false, additions: 0, deletions: 0, changedFiles: 0 })
    expect(prSummarySchema.safeParse({ ...pr, repo: 'sin-owner' }).success).toBe(false)
  })
})
