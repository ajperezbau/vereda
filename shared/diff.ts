import { diffSchema, type Diff, type DiffFile, type DiffHunk, type DiffLine } from './schema'

/**
 * Parser de `git diff` unificado. Sin dependencias: se ejecuta en el servidor
 * (y en tests) y los tipos se comparten con la UI.
 */

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  vue: 'vue',
  svelte: 'svelte',
  py: 'python',
  rb: 'ruby',
  go: 'go',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  json: 'json',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  md: 'markdown',
  mdx: 'markdown',
  css: 'css',
  scss: 'scss',
  html: 'html',
  htm: 'html',
  xml: 'xml',
  sql: 'sql',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  dockerfile: 'dockerfile',
  lock: 'lockfile'
}

export function detectLanguage(path: string): string | undefined {
  const base = path.split('/').pop()?.toLowerCase() ?? ''
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'dockerfile'
  const ext = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : ''
  return LANGUAGE_BY_EXT[ext]
}

/** Deshace el entrecomillado C-style que git aplica a rutas con caracteres especiales. */
export function unquoteGitPath(raw: string): string {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) return raw
  const src = raw.slice(1, -1)
  const bytes: number[] = []
  const encoder = new TextEncoder()
  const pushText = (text: string) => {
    for (const byte of encoder.encode(text)) bytes.push(byte)
  }

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (ch !== '\\') {
      pushText(ch)
      continue
    }
    const next = src[++i]
    if (next === undefined) break
    if (next === 'n') bytes.push(10)
    else if (next === 't') bytes.push(9)
    else if (next === 'r') bytes.push(13)
    else if (next === 'a') bytes.push(7)
    else if (next === 'b') bytes.push(8)
    else if (next === 'f') bytes.push(12)
    else if (next === 'v') bytes.push(11)
    else if (next === '"') bytes.push(34)
    else if (next === '\\') bytes.push(92)
    else if (/[0-7]/.test(next)) {
      let oct = next
      while (oct.length < 3 && i + 1 < src.length && /[0-7]/.test(src[i + 1]!)) {
        oct += src[++i]
      }
      bytes.push(Number.parseInt(oct, 8))
    } else {
      pushText(next)
    }
  }

  return new TextDecoder().decode(new Uint8Array(bytes))
}

function stripDiffPrefix(path: string): string {
  const unquoted = unquoteGitPath(path.trim())
  return unquoted.replace(/^[ab]\//, '')
}

function parseDiffGitLine(line: string): { oldPath: string | null, newPath: string | null } {
  const rest = line.slice('diff --git '.length)
  // Las rutas pueden contener espacios: buscamos el separador " b/" desde la derecha.
  let sepIndex = rest.lastIndexOf(' b/')
  if (sepIndex === -1) sepIndex = rest.indexOf(' b/')
  if (sepIndex === -1) return { oldPath: null, newPath: null }

  const oldPart = rest.slice(0, sepIndex)
  const newPart = rest.slice(sepIndex + 1)
  return {
    oldPath: stripDiffPrefix(oldPart),
    newPath: stripDiffPrefix(newPart)
  }
}

function parseMarkerPath(raw: string): string | null {
  const withoutTab = raw.includes('\t') ? raw.slice(0, raw.indexOf('\t')) : raw
  const trimmed = withoutTab.trim()
  if (trimmed === '/dev/null') return null
  return stripDiffPrefix(trimmed)
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@[ ]?(.*)$/

function parseHunk(lines: string[], start: number): { hunk: DiffHunk, next: number } {
  const header = lines[start]!
  const match = HUNK_HEADER.exec(header)
  if (!match) {
    return {
      hunk: { header, oldStart: 0, oldLines: 0, newStart: 0, newLines: 0, lines: [] },
      next: start + 1
    }
  }

  const oldStart = Number(match[1])
  const oldLines = match[2] === undefined ? 1 : Number(match[2])
  const newStart = Number(match[3])
  const newLines = match[4] === undefined ? 1 : Number(match[4])
  const section = match[5]?.trim() || undefined

  const out: DiffLine[] = []
  let oldRemaining = oldLines
  let newRemaining = newLines
  let oldLine = oldStart
  let newLine = newStart
  let i = start + 1

  while (i < lines.length && (oldRemaining > 0 || newRemaining > 0)) {
    const line = lines[i]!
    if (line.startsWith('\\')) {
      i++
      continue
    }
    if (line === '') break

    const marker = line[0]
    const content = line.slice(1)

    if (marker === '+') {
      out.push({ type: 'add', content, newLine })
      newLine++
      newRemaining--
      i++
    } else if (marker === '-') {
      out.push({ type: 'del', content, oldLine })
      oldLine++
      oldRemaining--
      i++
    } else if (marker === ' ') {
      out.push({ type: 'context', content, oldLine, newLine })
      oldLine++
      newLine++
      oldRemaining--
      newRemaining--
      i++
    } else {
      break
    }
  }

  while (i < lines.length && lines[i]!.startsWith('\\')) i++

  return {
    hunk: { header, oldStart, oldLines, newStart, newLines, section, lines: out },
    next: i
  }
}

export interface ExcerptLine {
  type: DiffLine['type']
  content: string
  oldLine?: number
  newLine?: number
}

/**
 * Extrae de un archivo del diff las líneas visibles de un extracto (por lado y
 * rango inclusivo). Devuelve [] si el rango no cae en ningún hunk.
 */
export function extractExcerptLines(
  file: DiffFile,
  range: { side: 'old' | 'new', start: number, end: number }
): ExcerptLine[] {
  for (const hunk of file.hunks) {
    const lines = hunk.lines
      .filter((line) => {
        const number = range.side === 'old' ? line.oldLine : line.newLine
        return number !== undefined && number >= range.start && number <= range.end
      })
      .map(line => ({
        type: line.type,
        content: line.content,
        ...(line.oldLine !== undefined ? { oldLine: line.oldLine } : {}),
        ...(line.newLine !== undefined ? { newLine: line.newLine } : {})
      }))
    if (lines.length > 0) return lines
  }
  return []
}

export function parseUnifiedDiff(raw: string): Diff {
  const lines = raw.split('\n')
  const files: DiffFile[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]!
    if (!line.startsWith('diff --git ')) {
      i++
      continue
    }

    const initial = parseDiffGitLine(line)
    let oldPath: string | null = initial.oldPath
    let newPath: string | null = initial.newPath
    let status: DiffFile['status'] = 'modified'
    let binary = false
    let oldMode: string | undefined
    let newMode: string | undefined
    let sawAdded = false
    let sawDeleted = false
    let sawRename = false
    let sawCopy = false
    let sawMinusDevNull = false
    let sawPlusDevNull = false

    const hunks: DiffHunk[] = []
    i++

    while (i < lines.length) {
      const l = lines[i]!
      if (l.startsWith('diff --git ')) break

      if (l.startsWith('@@')) {
        const parsed = parseHunk(lines, i)
        hunks.push(parsed.hunk)
        i = parsed.next
        continue
      }
      if (l.startsWith('new file mode ')) {
        sawAdded = true
        newMode = l.slice('new file mode '.length).trim()
        oldPath = null
        i++
        continue
      }
      if (l.startsWith('deleted file mode ')) {
        sawDeleted = true
        oldMode = l.slice('deleted file mode '.length).trim()
        newPath = null
        i++
        continue
      }
      if (l.startsWith('old mode ')) {
        oldMode = l.slice('old mode '.length).trim()
        i++
        continue
      }
      if (l.startsWith('new mode ')) {
        newMode = l.slice('new mode '.length).trim()
        i++
        continue
      }
      if (l.startsWith('rename from ')) {
        sawRename = true
        oldPath = unquoteGitPath(l.slice('rename from '.length).trim())
        i++
        continue
      }
      if (l.startsWith('rename to ')) {
        sawRename = true
        newPath = unquoteGitPath(l.slice('rename to '.length).trim())
        i++
        continue
      }
      if (l.startsWith('copy from ')) {
        sawCopy = true
        oldPath = unquoteGitPath(l.slice('copy from '.length).trim())
        i++
        continue
      }
      if (l.startsWith('copy to ')) {
        sawCopy = true
        newPath = unquoteGitPath(l.slice('copy to '.length).trim())
        i++
        continue
      }
      if (l.startsWith('--- ')) {
        const parsed = parseMarkerPath(l.slice(4))
        if (parsed === null) {
          sawMinusDevNull = true
          oldPath = null
        } else if (!sawRename && !sawCopy) {
          oldPath = parsed
        }
        i++
        continue
      }
      if (l.startsWith('+++ ')) {
        const parsed = parseMarkerPath(l.slice(4))
        if (parsed === null) {
          sawPlusDevNull = true
          newPath = null
        } else if (!sawRename && !sawCopy) {
          newPath = parsed
        }
        i++
        continue
      }
      if (l.startsWith('Binary files ') || l === 'GIT binary patch') {
        binary = true
        i++
        continue
      }
      // similarity index, index, etc.
      i++
    }

    if (sawAdded || (sawMinusDevNull && !sawDeleted)) status = 'added'
    else if (sawDeleted || sawPlusDevNull) status = 'deleted'
    else if (sawCopy) status = 'copied'
    else if (sawRename) status = 'renamed'
    else if (oldPath === null) status = 'added'
    else if (newPath === null) status = 'deleted'

    const path = status === 'deleted'
      ? (oldPath ?? newPath ?? '')
      : (newPath ?? oldPath ?? '')

    let additions = 0
    let deletions = 0
    for (const hunk of hunks) {
      for (const hunkLine of hunk.lines) {
        if (hunkLine.type === 'add') additions++
        else if (hunkLine.type === 'del') deletions++
      }
    }

    files.push({
      path,
      oldPath: oldPath ?? null,
      newPath: newPath ?? null,
      status,
      binary,
      ...(oldMode ? { oldMode } : {}),
      ...(newMode ? { newMode } : {}),
      ...(detectLanguage(path) ? { language: detectLanguage(path) } : {}),
      additions,
      deletions,
      hunks
    })
  }

  const diff: Diff = {
    files,
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
    changedFiles: files.length
  }

  return diffSchema.parse(diff)
}
