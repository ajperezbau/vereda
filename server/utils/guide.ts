import {
  guideSchema,
  type Diff,
  type DiffFile,
  type Excerpt,
  type Guide,
  type Note as GuideNote,
  type Stop as GuideStop,
  type TestRef
} from '../../shared/schema'
import { inferTestsForExcerpt } from '../../shared/test-heuristics'
import type { Harness, HarnessEvent } from './harness'
import {
  buildContextMd,
  buildGuidePrompt,
  buildHarnessMessage,
  buildRepairPrompt,
  writePrTourFiles,
  type GuidePromptInput
} from './prompt'

/** Errores de extracción/validación de la guía. */
export class GuideError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'GuideError'
  }
}

export class GuideParseError extends GuideError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'GuideParseError'
  }
}

export class GuideValidationError extends GuideError {
  constructor(message: string) {
    super(message)
    this.name = 'GuideValidationError'
  }
}

/* -------------------------------------------------------------------------- */
/*  Extracción de JSON desde el texto del agente                              */
/* -------------------------------------------------------------------------- */

function extractBalancedObject(text: string, start: number): string | null {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) return text.slice(start, i + 1)
    }
  }
  return null
}

export function extractJsonFromText(text: string): unknown {
  const trimmed = text.trim()
  if (!trimmed) throw new GuideParseError('La respuesta del agente está vacía.')

  const candidates: string[] = []
  const fence = /```(?:json)?\s*([\s\S]*?)```/gi
  let match: RegExpExecArray | null
  while ((match = fence.exec(trimmed)) !== null) {
    const inside = match[1]?.trim()
    if (inside) candidates.push(inside)
  }
  const firstBrace = trimmed.indexOf('{')
  if (firstBrace !== -1) {
    const balanced = extractBalancedObject(trimmed, firstBrace)
    if (balanced) candidates.push(balanced)
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) candidates.push(trimmed)
  if (candidates.length === 0) {
    throw new GuideParseError('La respuesta del agente no contiene un objeto JSON.')
  }

  let lastError: unknown
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch (error) {
      lastError = error
    }
  }
  throw new GuideParseError(
    `La respuesta del agente no contiene JSON válido: ${lastError instanceof Error ? lastError.message : 'formato inválido'}`
  )
}

/* -------------------------------------------------------------------------- */
/*  Normalización contra el diff real                                         */
/* -------------------------------------------------------------------------- */

function normalizePath(raw: string): string {
  return raw.trim().replace(/\\/g, '/').replace(/^\.\//, '')
}

function buildFileIndex(diff: Diff): Map<string, DiffFile> {
  const index = new Map<string, DiffFile>()
  for (const file of diff.files) {
    for (const candidate of [file.path, file.newPath, file.oldPath]) {
      if (!candidate) continue
      index.set(normalizePath(candidate), file)
    }
  }
  return index
}

function resolveFile(raw: string, index: Map<string, DiffFile>): DiffFile | undefined {
  if (!raw?.trim()) return undefined
  const normalized = normalizePath(raw)
  const direct = index.get(normalized)
  if (direct) return direct
  const stripped = normalized.replace(/^[ab]\//, '')
  return index.get(stripped)
}

/**
 * Comprueba que [start, end] caiga en un hunk del lado indicado. Si el rango
 * se sale del hunk por arriba se recorta al final del hunk y se limita a 25
 * líneas. Devuelve null si no empieza dentro de ningún hunk.
 */
function clampToHunk(file: DiffFile, side: 'old' | 'new', start: number, end: number): { start: number, end: number } | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  const s = Math.trunc(Math.min(start, end))
  let e = Math.trunc(Math.max(start, end))
  if (s <= 0) return null

  for (const hunk of file.hunks) {
    const numbers = hunk.lines
      .map(line => (side === 'old' ? line.oldLine : line.newLine))
      .filter((n): n is number => n !== undefined)
    if (numbers.length === 0) continue
    const min = Math.min(...numbers)
    const max = Math.max(...numbers)
    if (s < min || s > max) continue
    if (e > max) e = max
    if (e - s + 1 > 25) e = s + 24
    return { start: s, end: e }
  }
  return null
}

function hasNewSideLines(file: DiffFile): boolean {
  return file.hunks.some(hunk => hunk.lines.some(line => line.newLine !== undefined))
}

function normalizeExcerpts(raw: unknown, index: Map<string, DiffFile>, warnings: string[]): Excerpt[] {
  if (!Array.isArray(raw)) return []
  const out: Excerpt[] = []
  const seen = new Set<string>()

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const rawPath = typeof entry.path === 'string' ? entry.path : ''
    const file = resolveFile(rawPath, index)
    if (!file) {
      warnings.push(`Extracto descartado: "${rawPath}" no está en el diff.`)
      continue
    }
    if (file.binary) {
      warnings.push(`Extracto descartado: ${file.path} es binario.`)
      continue
    }

    let side: 'old' | 'new' = entry.side === 'old' ? 'old' : 'new'
    if (side === 'new' && !hasNewSideLines(file) && file.status === 'deleted') side = 'old'

    const start = Number(entry.start)
    const end = Number(entry.end)
    const range = clampToHunk(file, side, start, end)
    if (!range) {
      warnings.push(`Extracto descartado: ${file.path} (${side}) ${start}–${end} no cae dentro de un hunk.`)
      continue
    }

    const key = `${file.path}|${side}|${range.start}|${range.end}`
    if (seen.has(key)) {
      warnings.push(`Extracto duplicado omitido: ${file.path} ${range.start}–${range.end}.`)
      continue
    }
    seen.add(key)

    const caption = typeof entry.caption === 'string' && entry.caption.trim() ? entry.caption.trim() : undefined
    const note = typeof entry.note === 'string' && entry.note.trim() ? entry.note.trim() : undefined
    out.push({
      path: file.path,
      side,
      start: range.start,
      end: range.end,
      ...(caption ? { caption } : {}),
      ...(note ? { note } : {})
    })
  }
  return out
}

function normalizeFiles(
  raw: unknown,
  index: Map<string, DiffFile>,
  excerptPaths: Set<string>,
  warnings: string[]
): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const file = resolveFile(item, index)
    if (!file) {
      warnings.push(`Archivo ignorado en "files": "${item}" no está en el diff.`)
      continue
    }
    if (excerptPaths.has(file.path) || seen.has(file.path)) continue
    seen.add(file.path)
    out.push(file.path)
  }
  return out
}

function normalizeNotes(raw: unknown, index: Map<string, DiffFile>, warnings: string[]): GuideNote[] {
  if (!Array.isArray(raw)) return []
  const out: GuideNote[] = []
  for (const item of raw) {
    let body = ''
    let anchor: Record<string, unknown> | null = null
    if (typeof item === 'string') {
      body = item.trim()
    } else if (item && typeof item === 'object') {
      const entry = item as Record<string, unknown>
      body = typeof entry.body === 'string' ? entry.body.trim() : ''
      anchor = entry
    }
    if (!body) continue

    let path: string | undefined
    let side: 'old' | 'new' | undefined
    let line: number | undefined

    if (anchor) {
      const rawPath = typeof anchor.path === 'string' ? anchor.path : ''
      const file = rawPath ? resolveFile(rawPath, index) : undefined
      const rawSide = anchor.side === 'old' ? 'old' : anchor.side === 'new' ? 'new' : undefined
      const rawLine = anchor.line !== undefined ? Math.trunc(Number(anchor.line)) : undefined

      if (file) {
        path = file.path
        const anchorSide = rawSide ?? 'new'
        if (rawLine !== undefined && Number.isFinite(rawLine) && rawLine > 0) {
          if (clampToHunk(file, anchorSide, rawLine, rawLine)) {
            line = rawLine
            side = anchorSide
          } else {
            warnings.push(`Nota conservada sin anclar: la línea ${rawLine} de ${file.path} no está en un hunk.`)
          }
        } else if (rawSide) {
          side = rawSide
        }
      } else if (rawPath) {
        warnings.push(`Nota conservada sin anclar: "${rawPath}" no está en el diff.`)
      }
    }

    out.push({
      body,
      ...(path ? { path } : {}),
      ...(side ? { side } : {}),
      ...(line ? { line } : {})
    })
  }
  return out
}

function slugifyTitle(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

function normalizeTests(
  raw: unknown,
  index: Map<string, DiffFile>,
  excerptCount: number,
  warnings: string[]
): TestRef[] {
  if (!Array.isArray(raw)) return []
  const out: TestRef[] = []

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const rawPath = typeof entry.path === 'string' ? entry.path : ''
    const file = resolveFile(rawPath, index)
    if (!file) {
      warnings.push(`Test descartado: "${rawPath}" no está en el diff.`)
      continue
    }
    if (file.binary) {
      warnings.push(`Test descartado: ${file.path} es binario.`)
      continue
    }

    let side: 'old' | 'new' = entry.side === 'old' ? 'old' : 'new'
    if (side === 'new' && !hasNewSideLines(file) && file.status === 'deleted') side = 'old'

    const range = clampToHunk(file, side, Number(entry.start), Number(entry.end))
    if (!range) {
      warnings.push(`Test descartado: ${file.path} (${side}) ${String(entry.start)}–${String(entry.end)} no cae dentro de un hunk.`)
      continue
    }

    let forExcerpt: number | undefined
    if (entry.forExcerpt !== undefined && entry.forExcerpt !== null) {
      const candidate = Math.trunc(Number(entry.forExcerpt))
      if (Number.isFinite(candidate) && candidate >= 0 && candidate < excerptCount) {
        forExcerpt = candidate
      } else {
        warnings.push(`Test ${file.path}: forExcerpt ${String(entry.forExcerpt)} fuera de rango; queda asociado a toda la parada.`)
      }
    }

    const caption = typeof entry.caption === 'string' && entry.caption.trim()
      ? entry.caption.trim()
      : undefined

    out.push({
      path: file.path,
      side,
      start: range.start,
      end: range.end,
      ...(caption ? { caption } : {}),
      ...(forExcerpt !== undefined ? { forExcerpt } : {}),
      source: 'agent'
    })
  }

  return dedupeTests(out)
}

function testKey(test: TestRef): string {
  return `${test.path}|${test.side}|${test.start}|${test.end}|${test.forExcerpt ?? 'all'}`
}

function dedupeTests(tests: TestRef[]): TestRef[] {
  const seen = new Set<string>()
  const out: TestRef[] = []
  for (const test of tests) {
    const key = testKey(test)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(test)
  }
  return out
}

export interface NormalizeGuideInput {
  diff: Diff
  headSha: string
  model?: string
  fallbackTitle?: string
  generatedAt?: string
}

export interface NormalizeGuideResult {
  guide: Guide
  warnings: string[]
}

export function normalizeGuide(raw: unknown, input: NormalizeGuideInput): NormalizeGuideResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GuideValidationError('La salida del agente no es un objeto de guía.')
  }
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.stops)) {
    throw new GuideValidationError('La guía no incluye el array "stops".')
  }

  const fileIndex = buildFileIndex(input.diff)
  const warnings: string[] = []
  const rawStops = obj.stops.filter(
    (stop): stop is Record<string, unknown> => Boolean(stop) && typeof stop === 'object' && !Array.isArray(stop)
  )
  if (rawStops.length === 0) {
    throw new GuideValidationError('La guía no tiene paradas ("stops").')
  }
  if (rawStops.length !== obj.stops.length) {
    warnings.push('Se ignoraron paradas con formato inválido.')
  }

  const usedIds = new Set<string>()
  const stops: GuideStop[] = []
  let totalExcerpts = 0

  rawStops.forEach((stopRaw, position) => {
    const title = typeof stopRaw.title === 'string' ? stopRaw.title.trim() : ''
    if (!title) {
      throw new GuideValidationError(`La parada ${position + 1} no tiene título.`)
    }
    const summary = typeof stopRaw.summary === 'string' ? stopRaw.summary.trim() : ''
    const attention = typeof stopRaw.attention === 'string' && stopRaw.attention.trim()
      ? stopRaw.attention.trim()
      : undefined

    const excerpts = normalizeExcerpts(stopRaw.excerpts, fileIndex, warnings)
    const excerptPaths = new Set(excerpts.map(excerpt => excerpt.path))
    const files = normalizeFiles(stopRaw.files, fileIndex, excerptPaths, warnings)
    const notes = normalizeNotes(stopRaw.notes, fileIndex, warnings)
    const agentTests = normalizeTests(stopRaw.tests, fileIndex, excerpts.length, warnings)

    // Red de seguridad sin LLM: si el agente no asoció tests a un extracto,
    // buscamos candidatos por imports / nombres / misma carpeta en los tests de la PR.
    const tests: TestRef[] = [...agentTests]
    excerpts.forEach((excerpt, excerptIndex) => {
      const covered = agentTests.some(test => test.forExcerpt === undefined || test.forExcerpt === excerptIndex)
      if (covered) return
      tests.push(...inferTestsForExcerpt({
        diff: input.diff,
        sourcePath: excerpt.path,
        forExcerpt: excerptIndex
      }))
    })
    const finalTests = dedupeTests(tests)
    const questions = Array.isArray(stopRaw.questions)
      ? stopRaw.questions
          .filter((question): question is string => typeof question === 'string')
          .map(question => question.trim())
          .filter(Boolean)
      : []

    const rawId = typeof stopRaw.id === 'string'
      ? slugifyTitle(stopRaw.id)
      : ''
    const baseId = rawId || slugifyTitle(title) || `parada-${position + 1}`
    let id = baseId
    let suffix = 2
    while (usedIds.has(id)) {
      id = `${baseId}-${suffix++}`
    }
    usedIds.add(id)

    totalExcerpts += excerpts.length
    stops.push({
      id,
      title,
      summary,
      ...(attention ? { attention } : {}),
      excerpts,
      files,
      notes,
      questions,
      tests: finalTests
    })
  })

  if (totalExcerpts === 0) {
    throw new GuideValidationError('La guía no contiene extractos válidos del diff (rutas y rangos dentro de hunks).')
  }

  const title = typeof obj.title === 'string' && obj.title.trim()
    ? obj.title.trim()
    : input.fallbackTitle
  const summary = typeof obj.summary === 'string' && obj.summary.trim()
    ? obj.summary.trim()
    : undefined

  const guide = guideSchema.parse({
    version: 1,
    headSha: input.headSha,
    ...(input.model ? { model: input.model } : {}),
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    ...(title ? { title } : {}),
    ...(summary ? { summary } : {}),
    stops
  })

  return { guide, warnings }
}

export function parseGuideText(text: string, input: NormalizeGuideInput): NormalizeGuideResult {
  return normalizeGuide(extractJsonFromText(text), input)
}

/* -------------------------------------------------------------------------- */
/*  Orquestación: prompt + harness + validación con un reintento               */
/* -------------------------------------------------------------------------- */

export interface GenerateGuideOptions {
  worktree: string
  promptInput: GuidePromptInput
  harness: Harness
  model?: string
  timeoutMs?: number
  signal?: AbortSignal
  now?: () => Date
  onProgress?: (message: string) => void
}

export interface GenerateGuideResult {
  guide: Guide
  attempts: number
  warnings: string[]
}

function toolMessage(event: Extract<HarnessEvent, { type: 'tool' }>): string {
  const title = event.title?.trim()
  if (title && title !== event.tool) return `Herramienta ${event.tool}: ${title}`
  return `Herramienta ${event.tool}`
}

export async function generateGuide(options: GenerateGuideOptions): Promise<GenerateGuideResult> {
  const { worktree, promptInput, harness } = options
  const prompt = buildGuidePrompt(promptInput)
  const contextMd = buildContextMd(promptInput)
  await writePrTourFiles(worktree, {
    prompt,
    diffPatch: promptInput.rawDiff,
    contextMd
  })

  async function runOnce(message: string) {
    return harness.run({
      cwd: worktree,
      prompt: buildHarnessMessage(message),
      ...(options.model ? { model: options.model } : {}),
      ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
      onEvent: (event) => {
        if (event.type === 'tool') options.onProgress?.(toolMessage(event))
        else if (event.type === 'step-start') options.onProgress?.('Pensando…')
      }
    })
  }

  let previousText = ''
  let lastError: unknown

  for (let attempt = 1; attempt <= 2; attempt++) {
    let message = prompt
    if (attempt === 2) {
      const errorMessage = lastError instanceof Error ? lastError.message : String(lastError)
      message = buildRepairPrompt(prompt, errorMessage, previousText)
      await writePrTourFiles(worktree, {
        prompt,
        diffPatch: promptInput.rawDiff,
        contextMd,
        retryPrompt: message
      })
      options.onProgress?.('La respuesta no era válida; reintentando una vez…')
    }

    // Los errores del harness (timeout, cancelación, exit != 0) no se reintentan.
    const result = await runOnce(message)
    previousText = result.text

    try {
      const normalized = parseGuideText(result.text, {
        diff: promptInput.diff,
        headSha: promptInput.headSha,
        ...(options.model || result.model ? { model: options.model ?? result.model } : {}),
        fallbackTitle: promptInput.pr.title,
        generatedAt: (options.now ?? (() => new Date()))().toISOString()
      })
      return { guide: normalized.guide, attempts: attempt, warnings: normalized.warnings }
    } catch (error) {
      if (!(error instanceof GuideError)) throw error
      lastError = error
      if (attempt === 2) throw error
    }
  }

  throw lastError instanceof Error ? lastError : new GuideValidationError('No se pudo generar la guía.')
}
