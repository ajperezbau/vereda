import type { Diff, DiffFile, TestRef } from './schema'

/**
 * Heurísticos sin LLM para asociar tests cambiados en la PR a los extractos de
 * código de la guía: convención de nombres, imports y misma carpeta/paquete.
 * Todo se calcula sobre el diff (sin leer archivos completos).
 */

const TEST_DIR_SEGMENTS = new Set(['__tests__', 'test', 'tests', 'spec', 'specs', '__mocks__'])

const TEST_FILE_EXTENSIONS = /\.(?:py|rb|js|ts|jsx|tsx|mjs|cjs|go|rs|java|kt|kts|swift|cs|php)$/i

export function isTestFile(path: string): boolean {
  const normalized = path.replace(/\\/g, '/')
  const segments = normalized.split('/')
  const base = segments[segments.length - 1] ?? ''
  if (!base) return false
  const dirs = segments.slice(0, -1).map(segment => segment.toLowerCase())

  if (/\.(?:test|spec)\.[a-z0-9]+$/i.test(base)) return true
  if (/^test_.+\.[a-z0-9]+$/i.test(base)) return true
  if (/_(?:test|spec)\.[a-z0-9]+$/i.test(base)) return true
  if (/(?:Test|Tests|IT|Spec)\.(?:java|kt|kts|swift|cs|scala)$/.test(base)) return true
  if (dirs.some(segment => TEST_DIR_SEGMENTS.has(segment)) && TEST_FILE_EXTENSIONS.test(base)) return true
  return false
}

/** Nombre del test que se ve en las líneas de un hunk (it/test/describe/def/func…). */
export function extractTestName(lines: Array<{ content: string }>, path = ''): string | undefined {
  const patterns: RegExp[] = [
    /\b(?:it|test)(?:\.\w+)*\s*\(\s*(['"`])([^'"`]+)\1/,
    /\bdescribe(?:\.\w+)*\s*\(\s*(['"`])([^'"`]+)\1/,
    /\bfunc\s+(Test\w+)\s*\(/,
    /\bdef\s+(test_\w+)\s*\(/,
    /\bit\s+(['"])([^'"]+)\1\s+do\b/,
    /\bfn\s+(test_\w+)\s*\(/
  ]
  void path
  for (const pattern of patterns) {
    for (const line of lines) {
      const match = pattern.exec(line.content)
      const value = match?.[2] ?? match?.[1]
      if (value) return value.trim().slice(0, 140)
    }
  }
  return undefined
}

/* -------------------------------------------------------------------------- */
/*  Imports                                                                   */
/* -------------------------------------------------------------------------- */

export function extractImportSpecifiers(lines: Array<{ content: string }>, path: string): string[] {
  const specs = new Set<string>()
  const isGo = /\.go$/i.test(path)

  for (const { content } of lines) {
    for (const match of content.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) specs.add(match[1]!)
    for (const match of content.matchAll(/^\s*import\s+['"]([^'"]+)['"]/g)) specs.add(match[1]!)
    for (const match of content.matchAll(/\b(?:require|import)\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.add(match[1]!)

    const pyFrom = /^\s*from\s+([\w.]+)\s+import\s+/.exec(content)
    if (pyFrom?.[1]) specs.add(pyFrom[1])
    const pyImport = /^\s*import\s+([\w.]+)(?:\s+as\s+\w+)?\s*$/.exec(content)
    if (pyImport?.[1]) specs.add(pyImport[1])

    const rb = /^\s*require(?:_relative)?\s+['"]([^'"]+)['"]/.exec(content)
    if (rb?.[1]) specs.add(rb[1])

    if (isGo) {
      const goImport = /^\s*import\s+(?:\w+\s+)?["]([^"]+)["]/g
      for (const match of content.matchAll(goImport)) specs.add(match[1]!)
      const goBlockLine = /^\s*(?:[\w.]+\s+)?"([^"]+)"\s*$/.exec(content)
      if (goBlockLine?.[1]) specs.add(goBlockLine[1])
    }
  }

  return [...specs]
}

function dirnameOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index === -1 ? '' : path.slice(0, index)
}

function joinPosix(dir: string, rel: string): string {
  const parts = dir.split('/').filter(Boolean)
  for (const segment of rel.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') parts.pop()
    else parts.push(segment)
  }
  return parts.join('/')
}

const MODULE_EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.py', '.go', '.rb', '.java', '.kt', '.swift', '.cs']
const INDEX_SUFFIXES = ['/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.vue', '/__init__.py', '/mod.rs', '/lib.rs']

function normalizeModulePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '')
}

function stripExtension(path: string): string {
  return path.replace(/\.[^/.]+$/, '')
}

export function importMatchesSource(fromTestPath: string, spec: string, sourcePath: string): boolean {
  const source = normalizeModulePath(sourcePath)
  const sourceNoExt = stripExtension(source)

  if (spec.startsWith('.')) {
    const base = joinPosix(dirnameOf(fromTestPath), spec)
    const candidates = [
      ...MODULE_EXTENSIONS.map(ext => base + ext),
      ...INDEX_SUFFIXES.map(suffix => base + suffix)
    ].map(normalizeModulePath)
    return candidates.some(candidate =>
      candidate === source || stripExtension(candidate) === sourceNoExt
    )
  }

  // Python: from pkg.mod import …
  if (/^[\w.]+$/.test(spec) && /\.py$/i.test(source)) {
    const dotted = spec.replace(/\./g, '/')
    return source === `${dotted}.py` || source.endsWith(`/${dotted}.py`) || sourceNoExt === dotted || sourceNoExt.endsWith(`/${dotted}`)
  }

  // Aliases o paquetes: '@/utils/foo', 'pkg/sub/foo', 'github.com/x/y/pkg'
  const cleaned = spec.replace(/^[@~#]\//, '').replace(/^@[^/]+\//, '')
  const base = stripExtension(cleaned)
  if (!base) return false
  return sourceNoExt === base || sourceNoExt.endsWith(`/${base}`) || source === stripExtension(cleaned)
}

/* -------------------------------------------------------------------------- */
/*  Convención de nombres y misma carpeta/paquete                             */
/* -------------------------------------------------------------------------- */

function baseName(path: string): string {
  return path.replace(/\\/g, '/').split('/').pop() ?? ''
}

/** `foo.test.ts` → `foo`, `test_foo.py` → `foo`, `FooTest.java` → `Foo`. */
export function testTargetName(testPath: string): string | undefined {
  const base = baseName(testPath)
  const patterns = [
    /^(.+)\.(?:test|spec)\.[^.]+$/i,
    /^test_(.+)\.[^.]+$/i,
    /^(.+)_(?:test|spec)\.[^.]+$/i,
    /^(.+?)(?:Test|Tests|IT|Spec)\.[^.]+$/
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(base)
    if (match?.[1]) return match[1]
  }
  return undefined
}

export function namingMatches(sourcePath: string, testPath: string): boolean {
  const target = testTargetName(testPath)
  if (!target) return false
  const source = baseName(sourcePath)
  const sourceName = source.includes('.') ? stripExtension(source) : source
  return target.toLowerCase() === sourceName.toLowerCase()
}

function packageDir(path: string, stripRoots: RegExp): string {
  return dirnameOf(normalizeModulePath(path)).replace(stripRoots, '')
}

export function samePackage(sourcePath: string, testPath: string): boolean {
  const sourceDir = packageDir(sourcePath, /^(?:src|lib|app|packages)\//)
  const testDir = packageDir(testPath, /^(?:tests?|__tests__|specs?)\//)
  if (sourceDir && sourceDir === testDir) return true

  const sourceLeaf = sourceDir.split('/').filter(Boolean).pop() ?? ''
  const testLeaf = testDir.split('/').filter(Boolean).pop() ?? ''
  if (sourceLeaf && sourceLeaf === testLeaf) return true

  return dirnameOf(normalizeModulePath(sourcePath)) === dirnameOf(normalizeModulePath(testPath))
}

/* -------------------------------------------------------------------------- */
/*  Candidatos de test para un extracto                                       */
/* -------------------------------------------------------------------------- */

const SOURCE_CAPTION: Record<'import' | 'naming' | 'same-package', (sourcePath: string) => string> = {
  'import': source => `Test de la PR que importa \`${source}\`.`,
  'naming': source => `Test de la PR por convención de nombres para \`${source}\`.`,
  'same-package': source => `Test de la PR en la misma carpeta o paquete que \`${source}\`.`
}

function hasNewLines(file: DiffFile): boolean {
  return file.hunks.some(hunk => hunk.lines.some(line => line.newLine !== undefined))
}

export interface FallbackTestInput {
  diff: Diff
  sourcePath: string
  forExcerpt: number
}

/**
 * Asocia tests cambiados en la PR a un extracto de `sourcePath`. Prioriza
 * imports > convención de nombres > misma carpeta/paquete. Genera una entrada
 * por hunk del archivo de test (recortada a 25 líneas).
 */
export function inferTestsForExcerpt(input: FallbackTestInput): TestRef[] {
  const sourcePath = input.sourcePath
  if (isTestFile(sourcePath)) return []

  const results: TestRef[] = []
  const seen = new Set<string>()

  for (const file of input.diff.files) {
    if (!isTestFile(file.path) || file.path === sourcePath || file.binary) continue
    if (file.hunks.length === 0) continue

    const lines = file.hunks.flatMap(hunk => hunk.lines)
    let source: 'import' | 'naming' | 'same-package' | undefined
    const specs = extractImportSpecifiers(lines, file.path)
    if (specs.some(spec => importMatchesSource(file.path, spec, sourcePath))) source = 'import'
    else if (namingMatches(sourcePath, file.path)) source = 'naming'
    else if (samePackage(sourcePath, file.path)) source = 'same-package'
    if (!source) continue

    const fileHasNew = hasNewLines(file)
    for (const hunk of file.hunks) {
      const side: 'old' | 'new' = fileHasNew ? 'new' : 'old'
      const numbers = hunk.lines
        .map(line => (side === 'new' ? line.newLine : line.oldLine))
        .filter((n): n is number => n !== undefined)
      if (numbers.length === 0) continue
      const min = Math.min(...numbers)
      const max = Math.max(...numbers)
      const start = min
      const end = Math.min(max, start + 24)
      const key = `${file.path}|${side}|${start}|${end}`
      if (seen.has(key)) continue
      seen.add(key)
      results.push({
        path: file.path,
        side,
        start,
        end,
        caption: SOURCE_CAPTION[source](sourcePath),
        forExcerpt: input.forExcerpt,
        source
      })
    }
  }

  return results
}
