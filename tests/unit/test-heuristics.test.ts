import { describe, expect, it } from 'vitest'
import {
  extractImportSpecifiers,
  extractTestName,
  importMatchesSource,
  inferTestsForExcerpt,
  isTestFile,
  namingMatches,
  samePackage,
  testTargetName
} from '../../shared/test-heuristics'
import { parseUnifiedDiff } from '../../shared/diff'

describe('isTestFile', () => {
  it('reconoce convenciones comunes', () => {
    expect(isTestFile('shared/slug.test.ts')).toBe(true)
    expect(isTestFile('app/foo.spec.tsx')).toBe(true)
    expect(isTestFile('tests/unit/slug.ts')).toBe(true)
    expect(isTestFile('src/__tests__/helper.js')).toBe(true)
    expect(isTestFile('pkg/test_parser.py')).toBe(true)
    expect(isTestFile('pkg/parser_test.go')).toBe(true)
    expect(isTestFile('spec/models/user_spec.rb')).toBe(true)
    expect(isTestFile('src/main/FooTest.java')).toBe(true)
  })

  it('no confunde archivos normales', () => {
    expect(isTestFile('shared/slug.ts')).toBe(false)
    expect(isTestFile('app/utils/test-helpers.ts')).toBe(false)
    expect(isTestFile('src/latest.ts')).toBe(false)
    expect(isTestFile('README.md')).toBe(false)
    expect(isTestFile('')).toBe(false)
  })
})

describe('extractTestName', () => {
  it('extrae nombres de it/test/describe, Python, Go y Ruby', () => {
    expect(extractTestName([{ content: 'it(\'usa un TTL de 60s\', () => {' }])).toBe('usa un TTL de 60s')
    expect(extractTestName([{ content: 'test("calcula el total", async () => {' }])).toBe('calcula el total')
    expect(extractTestName([{ content: 'describe(\'slugify\', () => {' }])).toBe('slugify')
    expect(extractTestName([{ content: 'def test_unique_slug():' }], 'x_test.py')).toBe('test_unique_slug')
    expect(extractTestName([{ content: 'func TestSlugify(t *testing.T) {' }], 'x_test.go')).toBe('TestSlugify')
    expect(extractTestName([{ content: 'it \'incrementa el contador\' do' }], 'x_spec.rb')).toBe('incrementa el contador')
  })

  it('prefiere it/test sobre describe y devuelve undefined si no hay nombre', () => {
    expect(extractTestName([
      { content: 'describe(\'modulo\', () => {' },
      { content: '  it(\'caso concreto\', () => {' }
    ])).toBe('caso concreto')
    expect(extractTestName([{ content: 'expect(1).toBe(1)' }])).toBeUndefined()
  })
})

describe('importMatchesSource', () => {
  it('resuelve imports relativos con extensiones e index', () => {
    expect(importMatchesSource('tests/unit/slug.test.ts', '../../shared/slug', 'shared/slug.ts')).toBe(true)
    expect(importMatchesSource('src/foo/bar.test.tsx', './bar', 'src/foo/bar.tsx')).toBe(true)
    expect(importMatchesSource('src/foo/bar.test.ts', '../utils', 'src/utils/index.ts')).toBe(true)
    expect(importMatchesSource('src/foo/bar.test.ts', '../utils/other', 'src/utils/index.ts')).toBe(false)
  })

  it('resuelve alias y paquetes', () => {
    expect(importMatchesSource('tests/a.test.ts', '@/shared/slug', 'shared/slug.ts')).toBe(true)
    expect(importMatchesSource('tests/a.test.ts', '@vereda/shared/slug', 'shared/slug.ts')).toBe(true)
    expect(importMatchesSource('tests/test_parser.py', 'pkg.parser', 'pkg/parser.py')).toBe(true)
    expect(importMatchesSource('tests/test_parser.py', 'pkg.other', 'pkg/parser.py')).toBe(false)
  })
})

describe('extractImportSpecifiers', () => {
  it('extrae imports JS/TS, Python, Ruby y Go', () => {
    const js = extractImportSpecifiers([
      { content: 'import { slugify } from \'../../shared/slug\'' },
      { content: 'import \'@/styles.css\'' },
      { content: 'const x = require(\'./local\')' },
      { content: 'const y = await import(\'../lazy\')' }
    ], 'tests/unit/slug.test.ts')
    expect(js).toEqual(expect.arrayContaining(['../../shared/slug', '@/styles.css', './local', '../lazy']))

    expect(extractImportSpecifiers([{ content: 'from pkg.parser import parse' }], 'test_parser.py')).toContain('pkg.parser')
    expect(extractImportSpecifiers([{ content: 'require_relative \'../lib/foo\'' }], 'spec/foo_spec.rb')).toContain('../lib/foo')
    expect(extractImportSpecifiers([
      { content: 'import (' },
      { content: '  "github.com/acme/vereda/pkg/parser"' },
      { content: ')' }
    ], 'pkg/parser_test.go')).toContain('github.com/acme/vereda/pkg/parser')
  })
})

describe('namingMatches y samePackage', () => {
  it('extrae el nombre objetivo del test', () => {
    expect(testTargetName('tests/unit/slug.test.ts')).toBe('slug')
    expect(testTargetName('test_parser.py')).toBe('parser')
    expect(testTargetName('pkg/parser_test.go')).toBe('parser')
    expect(testTargetName('src/main/FooTest.java')).toBe('Foo')
    expect(testTargetName('README.md')).toBeUndefined()
  })

  it('asocia por convención de nombres', () => {
    expect(namingMatches('shared/slug.ts', 'tests/unit/slug.test.ts')).toBe(true)
    expect(namingMatches('pkg/parser.py', 'pkg/test_parser.py')).toBe(true)
    expect(namingMatches('pkg/parser.go', 'pkg/parser_test.go')).toBe(true)
    expect(namingMatches('src/Foo.java', 'src/test/FooTest.java')).toBe(true)
    expect(namingMatches('shared/slug.ts', 'tests/unit/other.test.ts')).toBe(false)
  })

  it('asocia por misma carpeta/paquete', () => {
    expect(samePackage('src/features/cache/ttl.ts', 'tests/features/cache/ttl.test.ts')).toBe(true)
    expect(samePackage('src/cache/ttl.ts', 'tests/cache/other.test.ts')).toBe(true)
    expect(samePackage('src/cache/ttl.ts', 'tests/unit/other.test.ts')).toBe(false)
    expect(samePackage('src/cache.ts', 'tests/cache.test.ts')).toBe(false)
  })
})

const PR_DIFF = `diff --git a/src/cache/ttl.ts b/src/cache/ttl.ts
index 1111111..2222222 100644
--- a/src/cache/ttl.ts
+++ b/src/cache/ttl.ts
@@ -1,2 +1,3 @@
 export const ttl = 60000
+export const max = 10
 export default ttl
diff --git a/src/parser.ts b/src/parser.ts
index 1111111..2222222 100644
--- a/src/parser.ts
+++ b/src/parser.ts
@@ -1,1 +1,2 @@
 export function parse() {}
+export function format() {}
diff --git a/tests/cache/ttl.test.ts b/tests/cache/ttl.test.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/tests/cache/ttl.test.ts
@@ -0,0 +1,4 @@
+import { ttl } from '../../src/cache/ttl'
+it('usa un TTL de 60s', () => {
+  expect(ttl).toBe(60000)
+})
diff --git a/tests/unit/parser.test.ts b/tests/unit/parser.test.ts
new file mode 100644
index 0000000..4444444
--- /dev/null
+++ b/tests/unit/parser.test.ts
@@ -0,0 +1,3 @@
+import { parse } from '../../src/parser'
+test('parsea', () => {})
+test('formatea', () => {})
diff --git a/tests/unit/misc.test.ts b/tests/unit/misc.test.ts
new file mode 100644
index 0000000..5555555
--- /dev/null
+++ b/tests/unit/misc.test.ts
@@ -0,0 +1,2 @@
+it('misc', () => {})
`
const DIFF = parseUnifiedDiff(PR_DIFF)

describe('inferTestsForExcerpt', () => {
  it('asocia por imports con prioridad y etiqueta el origen', () => {
    const tests = inferTestsForExcerpt({ diff: DIFF, sourcePath: 'src/parser.ts', forExcerpt: 0 })
    // tests/unit/parser.test.ts importa ../../src/parser (aunque además coincide por nombre)
    expect(tests).toHaveLength(1)
    expect(tests[0]).toMatchObject({
      path: 'tests/unit/parser.test.ts',
      side: 'new',
      start: 1,
      end: 3,
      forExcerpt: 0,
      source: 'import'
    })
    expect(tests[0]!.caption).toContain('importa')
  })

  it('usa convención de nombres cuando no hay import visible', () => {
    const diff = parseUnifiedDiff(`diff --git a/shared/slug.ts b/shared/slug.ts
index 1111111..2222222 100644
--- a/shared/slug.ts
+++ b/shared/slug.ts
@@ -1,1 +1,2 @@
 export const a = 1
+export const b = 2
diff --git a/tests/unit/slug.test.ts b/tests/unit/slug.test.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/tests/unit/slug.test.ts
@@ -0,0 +1,2 @@
+it('slugify', () => {})
+// sin import en el hunk
`)
    const tests = inferTestsForExcerpt({ diff, sourcePath: 'shared/slug.ts', forExcerpt: 1 })
    expect(tests).toHaveLength(1)
    expect(tests[0]).toMatchObject({
      path: 'tests/unit/slug.test.ts',
      source: 'naming',
      forExcerpt: 1
    })
    expect(tests[0]!.caption).toContain('convención de nombres')
  })

  it('usa misma carpeta/paquete como último recurso', () => {
    const tests = inferTestsForExcerpt({ diff: DIFF, sourcePath: 'src/cache/ttl.ts', forExcerpt: 0 })
    // ttl.test.ts importa el módulo → import; misc.test.ts no importa ni comparte nombre ni carpeta
    expect(tests.map(t => [t.path, t.source])).toEqual([['tests/cache/ttl.test.ts', 'import']])
  })

  it('no asocia nada si el archivo fuente es un test o no hay coincidencias', () => {
    expect(inferTestsForExcerpt({ diff: DIFF, sourcePath: 'tests/unit/misc.test.ts', forExcerpt: 0 })).toEqual([])
    expect(inferTestsForExcerpt({ diff: DIFF, sourcePath: 'docs/readme.md', forExcerpt: 0 })).toEqual([])
  })

  it('recorta cada hunk a 25 líneas y usa side old en tests eliminados', () => {
    const many = Array.from({ length: 40 }, (_, i) => `+line ${i + 1}`).join('\n')
    const diff = parseUnifiedDiff(`diff --git a/src/foo.ts b/src/foo.ts
index 1111111..2222222 100644
--- a/src/foo.ts
+++ b/src/foo.ts
@@ -1,1 +1,2 @@
 export const a = 1
+export const b = 2
diff --git a/tests/unit/foo.test.ts b/tests/unit/foo.test.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/tests/unit/foo.test.ts
@@ -0,0 +1,40 @@
${many}
diff --git a/tests/old.test.ts b/tests/old.test.ts
deleted file mode 100644
index 4444444..0000000
--- a/tests/old.test.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-import '../src/foo.ts'
-it('viejo', () => {})
`)
    const tests = inferTestsForExcerpt({ diff, sourcePath: 'src/foo.ts', forExcerpt: 0 })
    const bigTest = tests.find(t => t.path === 'tests/unit/foo.test.ts')
    expect(bigTest).toMatchObject({ side: 'new', start: 1, end: 25 })

    const deleted = tests.find(t => t.path === 'tests/old.test.ts')
    expect(deleted).toMatchObject({ side: 'old', start: 1, end: 2, source: 'import' })
  })
})
