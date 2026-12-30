import type { Guide, PrDetail } from '../../shared/schema'

export const mockPrList = [
  {
    number: 128,
    title: 'Cachear diffs por headSha y limpiar worktrees huérfanos',
    repo: 'acme/demo',
    author: { login: 'lucia-m', name: 'Lucía M.' },
    headRefName: 'feat/diff-cache',
    baseRefName: 'main',
    isDraft: false,
    reviewRequested: true,
    additions: 7,
    deletions: 1,
    changedFiles: 3,
    updatedAt: '2026-12-29T18:42:00Z'
  },
  {
    number: 131,
    title: 'Parsear archivos renombrados y binarios',
    repo: 'acme/demo',
    author: { login: 'tomas-dev', name: 'Tomás D.' },
    headRefName: 'fix/rename-parse',
    baseRefName: 'main',
    isDraft: true,
    reviewRequested: true,
    additions: 0,
    deletions: 0,
    changedFiles: 0,
    updatedAt: '2026-12-30T09:15:00Z'
  }
]

export const mockPrDetail: PrDetail = {
  pr: {
    number: 128,
    title: 'Cachear diffs por headSha y limpiar worktrees huérfanos',
    repo: 'acme/demo',
    author: { login: 'lucia-m', name: 'Lucía M.' },
    headRefName: 'feat/diff-cache',
    baseRefName: 'main',
    isDraft: false,
    reviewRequested: false,
    additions: 7,
    deletions: 1,
    changedFiles: 3,
    updatedAt: '2026-12-29T18:42:00Z',
    state: 'OPEN',
    url: 'https://github.com/acme/demo/pull/128',
    body: 'Añade una caché de diffs por headSha y barre worktrees huérfanos al arrancar.',
    reviewDecision: ''
  },
  headSha: 'a'.repeat(40),
  baseSha: 'b'.repeat(40),
  diff: {
    additions: 7,
    deletions: 1,
    changedFiles: 3,
    files: [
      {
        path: 'src/cache.ts',
        oldPath: 'src/cache.ts',
        newPath: 'src/cache.ts',
        status: 'modified',
        binary: false,
        language: 'typescript',
        additions: 1,
        deletions: 1,
        hunks: [{
          header: '@@ -1,3 +1,3 @@',
          oldStart: 1,
          oldLines: 3,
          newStart: 1,
          newLines: 3,
          lines: [
            { type: 'context', content: 'import { readCache } from "./store"', oldLine: 1, newLine: 1 },
            { type: 'del', content: 'const ttl = 1000', oldLine: 2 },
            { type: 'add', content: 'const ttl = 60000', newLine: 2 },
            { type: 'context', content: 'export default ttl', oldLine: 3, newLine: 3 }
          ]
        }]
      },
      {
        path: 'src/new-file.ts',
        oldPath: null,
        newPath: 'src/new-file.ts',
        status: 'added',
        binary: false,
        language: 'typescript',
        additions: 2,
        deletions: 0,
        hunks: [{
          header: '@@ -0,0 +1,2 @@',
          oldStart: 0,
          oldLines: 0,
          newStart: 1,
          newLines: 2,
          lines: [
            { type: 'add', content: 'export const x = 1', newLine: 1 },
            { type: 'add', content: 'export const y = 2', newLine: 2 }
          ]
        }]
      },
      {
        path: 'tests/cache.test.ts',
        oldPath: null,
        newPath: 'tests/cache.test.ts',
        status: 'added',
        binary: false,
        language: 'typescript',
        additions: 4,
        deletions: 0,
        hunks: [{
          header: '@@ -0,0 +1,4 @@',
          oldStart: 0,
          oldLines: 0,
          newStart: 1,
          newLines: 4,
          lines: [
            { type: 'add', content: 'import { ttl } from \'../src/cache\'', newLine: 1 },
            { type: 'add', content: 'it(\'usa un TTL de 60s\', () => {', newLine: 2 },
            { type: 'add', content: '  expect(ttl).toBe(60000)', newLine: 3 },
            { type: 'add', content: '})', newLine: 4 }
          ]
        }]
      }
    ]
  },
  threads: [{
    id: 'PRRT_1',
    isResolved: false,
    isOutdated: false,
    path: 'src/cache.ts',
    line: 2,
    originalLine: 2,
    startLine: null,
    side: 'RIGHT',
    comments: [{
      id: 'PRRC_1',
      databaseId: 555,
      author: { login: 'tomas-dev' },
      body: '¿Este TTL de 60s es intencional?',
      createdAt: '2026-12-29T19:00:00Z',
      url: 'https://github.com/acme/demo/pull/128#discussion_r555'
    }]
  }],
  checks: [
    { name: 'CI', status: 'success', workflow: 'ci', url: 'https://example.com/ci' },
    { name: 'lint', status: 'pending', workflow: 'ci' }
  ],
  commits: [{
    oid: 'c'.repeat(40),
    message: 'feat: cache de diffs por headSha',
    authoredAt: '2026-12-29T18:00:00Z',
    authorLogin: 'lucia-m',
    authorName: 'Lucía M.'
  }]
}

export const mockGuide: Guide = {
  version: 1,
  headSha: 'a'.repeat(40),
  generatedAt: '2026-12-30T12:00:00.000Z',
  title: 'Guía de la caché de diffs',
  summary: 'La PR añade una caché por headSha y un archivo auxiliar.',
  stops: [
    {
      id: 'ttl-cache',
      title: 'TTL de la caché',
      summary: 'El TTL pasa de 1s a 60s: la caché vive mucho más tiempo entre revisiones.',
      attention: 'El cambio de 1s a 60s puede retrasar la aparición de cambios nuevos.',
      excerpts: [{
        path: 'src/cache.ts',
        side: 'new',
        start: 1,
        end: 3,
        caption: 'El cambio de TTL está en la línea 2.'
      }],
      files: ['src/new-file.ts'],
      notes: [{
        body: 'La clave de caché incluye el headSha, así que un push nuevo no reutiliza entradas viejas.',
        path: 'src/cache.ts',
        side: 'new',
        line: 2
      }],
      questions: ['¿60 segundos es un TTL razonable para todas las PRs?'],
      tests: [{
        path: 'tests/cache.test.ts',
        side: 'new',
        start: 1,
        end: 4,
        caption: 'Comprueba que el TTL de la caché es de 60 s.',
        forExcerpt: 0,
        source: 'agent'
      }]
    },
    {
      id: 'archivo-nuevo',
      title: 'Archivo nuevo',
      summary: 'Se añade un archivo con helpers exportados.',
      excerpts: [{
        path: 'src/new-file.ts',
        side: 'new',
        start: 1,
        end: 2,
        caption: 'Helpers exportados.'
      }],
      files: [],
      notes: [],
      questions: [],
      tests: []
    }
  ]
}
