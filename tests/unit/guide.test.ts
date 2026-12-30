import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  GuideParseError,
  GuideValidationError,
  extractJsonFromText,
  generateGuide,
  normalizeGuide,
  parseGuideText,
  type GenerateGuideOptions
} from '../../server/utils/guide'
import type { Harness, HarnessRunOptions, HarnessRunResult } from '../../server/utils/harness'
import { parseUnifiedDiff } from '../../shared/diff'
import { samplePromptInput } from '../helpers/prompt-fixture'

const RAW_DIFF = `diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,5 @@
 const a = 1
-const b = 2
+const b = 3
+const c = 4
+const d = 5
 export default a
diff --git a/old.ts b/old.ts
deleted file mode 100644
index 4444444..0000000
--- a/old.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-line one
-line two
diff --git a/logo.png b/logo.png
new file mode 100644
index 0000000..7777777
Binary files /dev/null and b/logo.png differ
`
const DIFF = parseUnifiedDiff(RAW_DIFF)
const HEAD = 'abcdef1234567890abcdef1234567890abcdef12'

function validRaw(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Guía de la PR',
    summary: 'Resumen breve.',
    stops: [
      {
        id: 'cambio-central',
        title: 'Cambio en a.ts',
        summary: 'Cambia b y añade c y d.',
        attention: 'Revisa los valores.',
        excerpts: [{ path: 'src/a.ts', side: 'new', start: 1, end: 5, caption: 'Bloque principal' }],
        files: ['old.ts', 'logo.png'],
        notes: [{ body: 'Ojo con b', path: 'src/a.ts', side: 'new', line: 2 }],
        questions: ['¿Por qué cambia b?']
      }
    ],
    ...overrides
  }
}

describe('extractJsonFromText', () => {
  it('extrae JSON plano, con fences o rodeado de texto', () => {
    expect(extractJsonFromText('{"a":1}')).toEqual({ a: 1 })
    expect(extractJsonFromText('```json\n{"a":2}\n```')).toEqual({ a: 2 })
    expect(extractJsonFromText('Claro, aquí tienes:\n{"a":"con } llave"}\nEspero que sirva.')).toEqual({ a: 'con } llave' })
  })

  it('lanza GuideParseError si no hay JSON válido', () => {
    expect(() => extractJsonFromText('')).toThrow(GuideParseError)
    expect(() => extractJsonFromText('no tengo json')).toThrow(GuideParseError)
    expect(() => extractJsonFromText('{roto')).toThrow(GuideParseError)
  })
})

describe('normalizeGuide', () => {
  it('normaliza una guía válida y fuerza headSha, version y tests vacíos', () => {
    const { guide, warnings } = normalizeGuide(validRaw({ headSha: 'otro', tests: ['x'] }), {
      diff: DIFF,
      headSha: HEAD,
      model: 'provider/model',
      generatedAt: '2026-12-30T12:00:00.000Z'
    })

    expect(warnings).toEqual([])
    expect(guide.version).toBe(1)
    expect(guide.headSha).toBe(HEAD)
    expect(guide.model).toBe('provider/model')
    expect(guide.generatedAt).toBe('2026-12-30T12:00:00.000Z')
    expect(guide.title).toBe('Guía de la PR')
    expect(guide.stops[0]).toMatchObject({
      id: 'cambio-central',
      attention: 'Revisa los valores.',
      files: ['old.ts', 'logo.png'],
      tests: [],
      notes: [{ body: 'Ojo con b', path: 'src/a.ts', side: 'new', line: 2 }],
      questions: ['¿Por qué cambia b?']
    })
    expect(guide.stops[0]!.excerpts[0]).toEqual({
      path: 'src/a.ts', side: 'new', start: 1, end: 5, caption: 'Bloque principal'
    })
  })

  it('descarta extractos con rutas inexistentes, binarios o fuera de hunk', () => {
    const { guide, warnings } = normalizeGuide({
      stops: [{
        id: 's1',
        title: 'Parada',
        excerpts: [
          { path: 'no/existe.ts', start: 1, end: 3 },
          { path: 'logo.png', start: 1, end: 3 },
          { path: 'src/a.ts', start: 10, end: 12 },
          { path: 'src/a.ts', start: 2, end: 4 }
        ]
      }]
    }, { diff: DIFF, headSha: HEAD })

    expect(guide.stops[0]!.excerpts).toEqual([{ path: 'src/a.ts', side: 'new', start: 2, end: 4 }])
    expect(warnings.join('\n')).toContain('"no/existe.ts" no está en el diff')
    expect(warnings.join('\n')).toContain('logo.png es binario')
    expect(warnings.join('\n')).toContain('no cae dentro de un hunk')
  })

  it('recorta rangos que se salen del hunk y limita a 25 líneas', () => {
    const manyLines = Array.from({ length: 40 }, (_, i) => `+line ${i + 1}`).join('\n')
    const big = parseUnifiedDiff(`diff --git a/big.ts b/big.ts
new file mode 100644
index 0000000..1111111
--- /dev/null
+++ b/big.ts
@@ -0,0 +1,40 @@
${manyLines}
`)
    const { guide, warnings } = normalizeGuide({
      stops: [{
        title: 'Grande',
        excerpts: [
          { path: 'big.ts', start: 1, end: 999 },
          { path: 'big.ts', start: 30, end: 20 }
        ]
      }]
    }, { diff: big, headSha: HEAD })

    expect(guide.stops[0]!.excerpts[0]).toMatchObject({ start: 1, end: 25 })
    expect(guide.stops[0]!.excerpts[1]).toMatchObject({ start: 20, end: 30 })
    expect(warnings).toEqual([])
  })

  it('cambia a side old los extractos de archivos eliminados', () => {
    const { guide } = normalizeGuide({
      stops: [{
        title: 'Eliminado',
        excerpts: [{ path: 'old.ts', side: 'new', start: 1, end: 2 }]
      }]
    }, { diff: DIFF, headSha: HEAD })

    expect(guide.stops[0]!.excerpts[0]).toMatchObject({ path: 'old.ts', side: 'old', start: 1, end: 2 })
  })

  it('canonicaliza alias de renombrado y deduplica archivos y extractos', () => {
    const withRename = parseUnifiedDiff(`diff --git a/old-name.ts b/new-name.ts
similarity index 80%
rename from old-name.ts
rename to new-name.ts
index 5555555..6666666 100644
--- a/old-name.ts
+++ b/new-name.ts
@@ -1,2 +1,2 @@
 keep
-old
+new
`)
    const { guide, warnings } = normalizeGuide({
      stops: [{
        title: 'Rename',
        excerpts: [
          { path: 'old-name.ts', start: 1, end: 2 },
          { path: 'new-name.ts', start: 1, end: 2 }
        ],
        files: ['old-name.ts', 'no-existe.ts']
      }]
    }, { diff: withRename, headSha: HEAD })

    expect(guide.stops[0]!.excerpts).toEqual([{ path: 'new-name.ts', side: 'new', start: 1, end: 2 }])
    expect(guide.stops[0]!.files).toEqual([])
    expect(warnings.join('\n')).toContain('duplicado')
    expect(warnings.join('\n')).toContain('no-existe.ts')
  })

  it('conserva notas sin anclar si el path o la línea no son válidos', () => {
    const { guide, warnings } = normalizeGuide({
      stops: [{
        id: 's1',
        title: 'Notas',
        excerpts: [{ path: 'src/a.ts', start: 1, end: 2 }],
        notes: [
          'nota suelta',
          { body: 'ancla rota', path: 'no/existe.ts', line: 3 },
          { body: 'línea fuera', path: 'src/a.ts', side: 'new', line: 99 },
          { body: 'ancla ok', path: 'src/a.ts', side: 'new', line: 3 }
        ]
      }]
    }, { diff: DIFF, headSha: HEAD })

    expect(guide.stops[0]!.notes).toEqual([
      { body: 'nota suelta' },
      { body: 'ancla rota' },
      { body: 'línea fuera', path: 'src/a.ts' },
      { body: 'ancla ok', path: 'src/a.ts', side: 'new', line: 3 }
    ])
    expect(warnings.join('\n')).toContain('conservada sin anclar')
  })

  it('genera ids únicos aunque falten o se repitan', () => {
    const { guide } = normalizeGuide({
      stops: [
        { title: 'Uno', excerpts: [{ path: 'src/a.ts', start: 1, end: 2 }] },
        { id: 'dup', title: 'Dos', excerpts: [{ path: 'src/a.ts', start: 3, end: 4 }] },
        { id: 'dup', title: 'Tres', files: ['old.ts'] }
      ]
    }, { diff: DIFF, headSha: HEAD })

    expect(guide.stops.map(s => s.id)).toEqual(['uno', 'dup', 'dup-2'])
  })

  it('lanza GuideValidationError con mensajes claros', () => {
    expect(() => normalizeGuide(null, { diff: DIFF, headSha: HEAD })).toThrow(GuideValidationError)
    expect(() => normalizeGuide({}, { diff: DIFF, headSha: HEAD })).toThrow(/stops/)
    expect(() => normalizeGuide({ stops: [] }, { diff: DIFF, headSha: HEAD })).toThrow(/paradas/)

    let message = ''
    try {
      normalizeGuide({
        stops: [{ title: 'Sin extractos', excerpts: [{ path: 'no.ts', start: 1, end: 2 }] }]
      }, { diff: DIFF, headSha: HEAD })
    } catch (error) {
      message = error instanceof Error ? error.message : ''
    }
    expect(message).toContain('extractos válidos')
  })
})

describe('parseGuideText', () => {
  it('combina extracción y normalización', () => {
    const text = '```json\n' + JSON.stringify(validRaw()) + '\n```'
    const { guide } = parseGuideText(text, { diff: DIFF, headSha: HEAD, fallbackTitle: 'Fallback' })
    expect(guide.stops).toHaveLength(1)
    expect(guide.title).toBe('Guía de la PR')
  })
})

describe('normalizeGuide: tests[]', () => {
  const TEST_DIFF = parseUnifiedDiff(`diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,3 +1,4 @@
 const a = 1
-const b = 2
+const b = 3
+const c = 4
 export default a
diff --git a/tests/a.test.ts b/tests/a.test.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/tests/a.test.ts
@@ -0,0 +1,3 @@
+import { a } from '../src/a'
+it('suma', () => {})
+// fin
`)

  it('valida tests del agente, fuerza source agent y respeta forExcerpt', () => {
    const { guide, warnings } = normalizeGuide({
      stops: [{
        id: 's1',
        title: 'Parada',
        excerpts: [
          { path: 'src/a.ts', start: 1, end: 2 },
          { path: 'src/a.ts', start: 3, end: 4 }
        ],
        tests: [
          { path: 'tests/a.test.ts', start: 1, end: 3, caption: 'Cubre el cambio', forExcerpt: 1, source: 'naming' },
          { path: 'tests/a.test.ts', start: 1, end: 3, forExcerpt: 1 },
          { path: 'no/existe.test.ts', start: 1, end: 2 },
          { path: 'tests/a.test.ts', start: 50, end: 60 },
          { path: 'tests/a.test.ts', start: 1, end: 2, forExcerpt: 99 }
        ]
      }]
    }, { diff: TEST_DIFF, headSha: HEAD })

    const stop = guide.stops[0]!
    expect(stop.tests).toEqual([
      { path: 'tests/a.test.ts', side: 'new', start: 1, end: 3, caption: 'Cubre el cambio', forExcerpt: 1, source: 'agent' },
      { path: 'tests/a.test.ts', side: 'new', start: 1, end: 2, source: 'agent' }
    ])
    expect(warnings.join('\n')).toContain('no está en el diff')
    expect(warnings.join('\n')).toContain('no cae dentro de un hunk')
    expect(warnings.join('\n')).toContain('forExcerpt 99 fuera de rango')
  })

  it('rellena con heurísticos (imports) los extractos sin tests del agente', () => {
    const { guide } = normalizeGuide({
      stops: [{
        id: 's1',
        title: 'Parada',
        excerpts: [{ path: 'src/a.ts', side: 'new', start: 1, end: 2 }],
        tests: []
      }]
    }, { diff: TEST_DIFF, headSha: HEAD })

    const tests = guide.stops[0]!.tests
    expect(tests).toHaveLength(1)
    expect(tests[0]).toMatchObject({
      path: 'tests/a.test.ts',
      side: 'new',
      start: 1,
      end: 3,
      forExcerpt: 0,
      source: 'import'
    })
    expect(tests[0]!.caption).toContain('importa')
  })

  it('no rellena heurísticos si el agente ya cubre el extracto (con forExcerpt o a nivel parada)', () => {
    const scoped = normalizeGuide({
      stops: [{
        title: 'Parada',
        excerpts: [{ path: 'src/a.ts', start: 1, end: 2 }],
        tests: [{ path: 'tests/a.test.ts', start: 2, end: 3, forExcerpt: 0 }]
      }]
    }, { diff: TEST_DIFF, headSha: HEAD })
    expect(scoped.guide.stops[0]!.tests).toHaveLength(1)
    expect(scoped.guide.stops[0]!.tests[0]).toMatchObject({ source: 'agent', forExcerpt: 0 })

    const stopLevel = normalizeGuide({
      stops: [{
        title: 'Parada',
        excerpts: [{ path: 'src/a.ts', start: 1, end: 2 }],
        tests: [{ path: 'tests/a.test.ts', start: 2, end: 3 }]
      }]
    }, { diff: TEST_DIFF, headSha: HEAD })
    expect(stopLevel.guide.stops[0]!.tests).toHaveLength(1)
    expect(stopLevel.guide.stops[0]!.tests[0]!.source).toBe('agent')
  })

  it('rellena solo los extractos sin cobertura cuando el agente cubre uno de dos', () => {
    const { guide } = normalizeGuide({
      stops: [{
        title: 'Parada',
        excerpts: [
          { path: 'src/a.ts', start: 1, end: 2 },
          { path: 'src/a.ts', start: 3, end: 4 }
        ],
        tests: [{ path: 'tests/a.test.ts', start: 2, end: 3, forExcerpt: 0 }]
      }]
    }, { diff: TEST_DIFF, headSha: HEAD })

    const tests = guide.stops[0]!.tests
    expect(tests.filter(t => t.source === 'agent')).toHaveLength(1)
    expect(tests.find(t => t.forExcerpt === 1)).toMatchObject({ source: 'import', path: 'tests/a.test.ts' })
  })
})

describe('generateGuide', () => {
  function fakeHarness(outputs: Array<string | Error>, calls: HarnessRunOptions[] = []): Harness {
    let index = 0
    return {
      id: 'fake',
      name: 'Fake',
      run: async (options) => {
        calls.push(options)
        const next = outputs[Math.min(index++, outputs.length - 1)]!
        if (next instanceof Error) throw next
        const result: HarnessRunResult = { text: next, events: [{ type: 'text', text: next }] }
        return result
      }
    }
  }

  function withInput(overrides: Partial<GenerateGuideOptions> = {}): GenerateGuideOptions {
    return {
      worktree: '',
      promptInput: samplePromptInput(),
      harness: fakeHarness([JSON.stringify(validRaw())]),
      now: () => new Date('2026-12-30T12:00:00.000Z'),
      ...overrides
    }
  }

  it('genera la guía, escribe .pr-tour y emite progreso', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vereda-guide-'))
    try {
      const progress: string[] = []
      const calls: HarnessRunOptions[] = []
      const result = await generateGuide(withInput({
        worktree: dir,
        harness: fakeHarness([JSON.stringify(validRaw())], calls),
        model: 'provider/model',
        onProgress: message => progress.push(message)
      }))

      expect(result.attempts).toBe(1)
      expect(result.guide.headSha).toBe(samplePromptInput().headSha)
      expect(result.guide.model).toBe('provider/model')
      expect(result.guide.generatedAt).toBe('2026-12-30T12:00:00.000Z')
      expect(calls).toHaveLength(1)
      expect(calls[0]!.model).toBe('provider/model')
      expect(await readFile(join(dir, '.pr-tour/prompt.md'), 'utf8')).toContain('Eres un revisor de código')
      expect(await readFile(join(dir, '.pr-tour/diff.patch'), 'utf8')).toContain('diff --git a/src/a.ts')
      expect(await readFile(join(dir, '.pr-tour/context.md'), 'utf8')).toContain('Cambiar cálculo de b')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('reintenta una vez si la salida no es válida y guarda prompt.retry.md', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vereda-guide-'))
    try {
      const calls: HarnessRunOptions[] = []
      const progress: string[] = []
      const result = await generateGuide(withInput({
        worktree: dir,
        harness: fakeHarness(['no es json', JSON.stringify(validRaw())], calls),
        onProgress: message => progress.push(message)
      }))

      expect(result.attempts).toBe(2)
      expect(calls).toHaveLength(2)
      expect(calls[1]!.prompt).toContain('Tu respuesta anterior no pasó la validación')
      expect(calls[1]!.prompt).toContain('no es json')
      expect(await readFile(join(dir, '.pr-tour/prompt.retry.md'), 'utf8')).toContain('no pasó la validación')
      expect(progress.join('\n')).toContain('reintentando una vez')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('si el reintento también falla, lanza el error de validación', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vereda-guide-'))
    try {
      const calls: HarnessRunOptions[] = []
      await expect(generateGuide(withInput({
        worktree: dir,
        harness: fakeHarness(['{"stops":[]}', '{"stops":[]}'], calls)
      }))).rejects.toThrow(GuideValidationError)
      expect(calls).toHaveLength(2)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('no reintenta errores del harness (timeout, cancelación, exit)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vereda-guide-'))
    try {
      const calls: HarnessRunOptions[] = []
      const timeout = new Error('opencode agotó el tiempo de espera (15 min)')
      await expect(generateGuide(withInput({
        worktree: dir,
        harness: fakeHarness([timeout, JSON.stringify(validRaw())], calls)
      }))).rejects.toThrow('agotó el tiempo')
      expect(calls).toHaveLength(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
