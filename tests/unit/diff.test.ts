import { describe, expect, it } from 'vitest'
import { parseUnifiedDiff, detectLanguage, unquoteGitPath } from '../../shared/diff'

const SAMPLE_DIFF = `diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,4 +1,5 @@ function foo() {
 const a = 1
-const b = 2
+const b = 3
+const c = 4
 const d = 5
 return a + b + d
diff --git a/new.ts b/new.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/new.ts
@@ -0,0 +1,2 @@
+export const x = 1
+export const y = 2
diff --git a/old.ts b/old.ts
deleted file mode 100644
index 4444444..0000000
--- a/old.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-line one
-line two
diff --git a/old-name.ts b/new-name.ts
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
diff --git a/logo.png b/logo.png
new file mode 100644
index 0000000..7777777
Binary files /dev/null and b/logo.png differ
diff --git a/script.sh b/script.sh
old mode 100644
new mode 100755
diff --git a/with space.ts b/with space.ts
index 8888888..9999999 100644
--- a/with space.ts
+++ b/with space.ts
@@ -1,1 +1,1 @@
-old
+new
`

describe('parseUnifiedDiff', () => {
  const diff = parseUnifiedDiff(SAMPLE_DIFF)

  it('parsea todos los archivos con su estado', () => {
    expect(diff.files.map(f => [f.path, f.status])).toEqual([
      ['src/a.ts', 'modified'],
      ['new.ts', 'added'],
      ['old.ts', 'deleted'],
      ['new-name.ts', 'renamed'],
      ['logo.png', 'added'],
      ['script.sh', 'modified'],
      ['with space.ts', 'modified']
    ])
  })

  it('calcula totales de líneas y archivos', () => {
    expect(diff.changedFiles).toBe(7)
    expect(diff.additions).toBe(6)
    expect(diff.deletions).toBe(5)
    const a = diff.files[0]!
    expect(a.additions).toBe(2)
    expect(a.deletions).toBe(1)
    expect(a.language).toBe('typescript')
  })

  it('numera líneas old/new en hunks y conserva la sección', () => {
    const hunk = diff.files[0]!.hunks[0]!
    expect(hunk.header).toBe('@@ -1,4 +1,5 @@ function foo() {')
    expect(hunk.oldStart).toBe(1)
    expect(hunk.oldLines).toBe(4)
    expect(hunk.newStart).toBe(1)
    expect(hunk.newLines).toBe(5)
    expect(hunk.section).toBe('function foo() {')
    expect(hunk.lines.map(l => [l.type, l.oldLine, l.newLine, l.content])).toEqual([
      ['context', 1, 1, 'const a = 1'],
      ['del', 2, undefined, 'const b = 2'],
      ['add', undefined, 2, 'const b = 3'],
      ['add', undefined, 3, 'const c = 4'],
      ['context', 3, 4, 'const d = 5'],
      ['context', 4, 5, 'return a + b + d']
    ])
  })

  it('marca binarios y cambios de modo sin hunks', () => {
    const logo = diff.files.find(f => f.path === 'logo.png')!
    expect(logo.binary).toBe(true)
    expect(logo.hunks).toEqual([])
    expect(logo.oldPath).toBeNull()
    expect(logo.newPath).toBe('logo.png')

    const script = diff.files.find(f => f.path === 'script.sh')!
    expect(script.hunks).toEqual([])
    expect(script.oldMode).toBe('100644')
    expect(script.newMode).toBe('100755')
  })

  it('conserva oldPath/newPath en renombrados y borrados', () => {
    const renamed = diff.files.find(f => f.path === 'new-name.ts')!
    expect(renamed.oldPath).toBe('old-name.ts')
    expect(renamed.newPath).toBe('new-name.ts')

    const deleted = diff.files.find(f => f.path === 'old.ts')!
    expect(deleted.oldPath).toBe('old.ts')
    expect(deleted.newPath).toBeNull()
  })

  it('soporta diff vacío', () => {
    expect(parseUnifiedDiff('')).toEqual({ files: [], additions: 0, deletions: 0, changedFiles: 0 })
  })

  it('tolera marcas de "No newline at end of file"', () => {
    const raw = `diff --git a/end.ts b/end.ts
index 1111111..2222222 100644
--- a/end.ts
+++ b/end.ts
@@ -1,2 +1,2 @@
 a
-b
\\ No newline at end of file
+b
\\ No newline at end of file
`
    const parsed = parseUnifiedDiff(raw)
    expect(parsed.files[0]!.hunks[0]!.lines.map(l => l.type)).toEqual(['context', 'del', 'add'])
  })

  it('parsea hunks múltiples del mismo archivo', () => {
    const raw = `diff --git a/x.ts b/x.ts
index 1111111..2222222 100644
--- a/x.ts
+++ b/x.ts
@@ -1,2 +1,2 @@
-a
+A
 b
@@ -10,2 +10,2 @@
 c
-d
+D
`
    const parsed = parseUnifiedDiff(raw)
    const file = parsed.files[0]!
    expect(file.hunks).toHaveLength(2)
    expect(file.hunks[1]!.oldStart).toBe(10)
    expect(file.hunks[1]!.lines[0]!.oldLine).toBe(10)
    expect(file.hunks[1]!.lines[0]!.newLine).toBe(10)
  })

  it('quita comillas y escapes de git en rutas', () => {
    expect(unquoteGitPath('"a/archivo \\"raro\\".ts"')).toBe('a/archivo "raro".ts')
    expect(unquoteGitPath('a/normal.ts')).toBe('a/normal.ts')
    expect(unquoteGitPath('"a/caf\\303\\251.ts"')).toBe('a/café.ts')
  })

  it('detecta lenguajes por extensión', () => {
    expect(detectLanguage('app/Foo.vue')).toBe('vue')
    expect(detectLanguage('Dockerfile')).toBe('dockerfile')
    expect(detectLanguage('src/main.go')).toBe('go')
    expect(detectLanguage('desconocido.qqq')).toBeUndefined()
  })
})
