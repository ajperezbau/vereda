import { execa } from 'execa'
import { SUPPORTED_OPENCODE_MAJOR } from '../../shared/schema'
import { filteredEnv, isMissingBinary, runCli, CliError } from './runCli'
import { DEFAULT_HARNESS_TIMEOUT_MS, type Harness, type HarnessEvent, type HarnessRunOptions, type HarnessRunResult } from './harness'

/**
 * OpenCode (2.x): detección para el preflight y harness de solo lectura.
 * `opencode run --format json --archived --standalone` con un agente propio
 * (`vereda-readonly`) y reglas de permisos que deniegan edición, shell y red.
 */

export interface OpencodeProbe {
  installed: boolean
  version?: string
  compatible: boolean
  authenticated?: boolean
  error?: string
}

export function parseVersion(output: string): string | undefined {
  const match = /(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/.exec(output)
  return match?.[1]
}

export function majorOf(version: string): number | undefined {
  const major = Number.parseInt(version.split('.')[0] ?? '', 10)
  return Number.isNaN(major) ? undefined : major
}

export function isCompatibleVersion(version: string): boolean {
  return majorOf(version) === SUPPORTED_OPENCODE_MAJOR
}

export async function probeOpencode(): Promise<OpencodeProbe> {
  let version: string | undefined
  try {
    const result = await runCli('opencode', ['--version'], { timeout: 10_000 })
    version = parseVersion(result.stdout) ?? (result.stdout.trim() || undefined)
  } catch (error) {
    if (isMissingBinary(error)) {
      return {
        installed: false,
        compatible: false,
        error: 'No se encontró `opencode` en el PATH.'
      }
    }
    return {
      installed: false,
      compatible: false,
      error: error instanceof Error ? error.message : String(error)
    }
  }

  if (!version) {
    return { installed: true, compatible: false, error: 'No se pudo leer la versión de opencode.' }
  }

  const compatible = isCompatibleVersion(version)
  let authenticated: boolean | undefined
  try {
    const auth = await runCli('opencode', ['auth', 'list'], { timeout: 10_000 })
    // `opencode auth list` imprime una tabla; "stored" indica credencial guardada.
    authenticated = /\b(stored|logged in|authenticated)\b/i.test(auth.stdout)
      || /opencode-go|anthropic|openai|github-copilot|openrouter|google/i.test(auth.stdout)
  } catch {
    authenticated = undefined
  }

  return { installed: true, version, compatible, authenticated }
}

/* -------------------------------------------------------------------------- */
/*  Permisos de solo lectura (OpenCode 2.x: lista `permissions`, gana la última) */
/* -------------------------------------------------------------------------- */

export const OPENCODE_READONLY_AGENT = 'vereda-readonly'

export interface PermissionRule {
  action: string
  resource: string
  effect: 'allow' | 'deny' | 'ask'
}

/**
 * La última regla que coincide gana. Primero denegamos todo (edición, shell,
 * red, subagentes, preguntas…) y después permitimos solo lectura/búsqueda.
 * Se deniegan `.env` salvo `.env.example`.
 */
export const READONLY_PERMISSION_RULES: PermissionRule[] = [
  { action: '*', resource: '*', effect: 'deny' },
  { action: 'read', resource: '*', effect: 'allow' },
  { action: 'glob', resource: '*', effect: 'allow' },
  { action: 'grep', resource: '*', effect: 'allow' },
  { action: 'list', resource: '*', effect: 'allow' },
  { action: 'read', resource: '*.env', effect: 'deny' },
  { action: 'read', resource: '*.env.*', effect: 'deny' },
  { action: 'read', resource: '*.env.example', effect: 'allow' }
]

export function buildReadOnlyConfig(): string {
  return JSON.stringify({
    $schema: 'https://opencode.ai/config.json',
    agents: {
      [OPENCODE_READONLY_AGENT]: {
        mode: 'primary',
        description: 'Revisión de PR en modo solo lectura (sin edición, shell ni red)',
        permissions: READONLY_PERMISSION_RULES
      }
    },
    permissions: READONLY_PERMISSION_RULES
  })
}

function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .split('')
    .map(ch => ('\\^$.|+()[]{}'.includes(ch) ? `\\${ch}` : ch === '*' ? '.*' : ch === '?' ? '.' : ch))
    .join('')
  return new RegExp(`^${escaped}$`)
}

/** Evalúa una lista ordenada de reglas como hace OpenCode: coincide la última. */
export function evaluatePermission(
  rules: readonly PermissionRule[],
  action: string,
  resource: string
): 'allow' | 'deny' | 'ask' {
  let effect: 'allow' | 'deny' | 'ask' = 'ask'
  for (const rule of rules) {
    if (!globToRegExp(rule.action).test(action)) continue
    if (!globToRegExp(rule.resource).test(resource)) continue
    effect = rule.effect
  }
  return effect
}

/* -------------------------------------------------------------------------- */
/*  Parseo del stream JSON de `opencode run --format json`                    */
/* -------------------------------------------------------------------------- */

export function parseOpencodeEventLine(line: string): HarnessEvent | null {
  const trimmed = line.trim()
  if (!trimmed.startsWith('{')) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object') return null

  const data = parsed as { type?: unknown, part?: Record<string, unknown>, message?: unknown, error?: unknown }
  const part = data.part && typeof data.part === 'object' ? data.part : undefined

  switch (data.type) {
    case 'text': {
      if (typeof part?.text !== 'string') return null
      return { type: 'text', text: part.text }
    }
    case 'tool_use':
    case 'tool': {
      const tool = typeof part?.tool === 'string' ? part.tool : 'herramienta'
      const state = part?.state && typeof part.state === 'object' ? (part.state as Record<string, unknown>) : undefined
      const status = typeof state?.status === 'string' ? state.status : 'unknown'
      const title = typeof state?.title === 'string' ? state.title : undefined
      return { type: 'tool', tool, status, ...(title ? { title } : {}) }
    }
    case 'step_start':
      return { type: 'step-start' }
    case 'step_finish': {
      const reason = typeof part?.reason === 'string' ? part.reason : undefined
      return { type: 'step-finish', ...(reason ? { reason } : {}) }
    }
    case 'error': {
      const err = data.error && typeof data.error === 'object' ? (data.error as Record<string, unknown>) : undefined
      const message = typeof data.message === 'string'
        ? data.message
        : typeof err?.message === 'string' ? err.message : 'Error de OpenCode'
      return { type: 'error', message }
    }
    default:
      return null
  }
}

/* -------------------------------------------------------------------------- */
/*  Harness                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Espera a que terminen de leerse stdout/stderr, pero sin colgarse si un
 * subproceso hijo mantiene los pipes abiertos (p. ej. tras un timeout).
 */
async function settleStreams(
  streams: Array<NodeJS.ReadableStream | null | undefined>,
  tasks: Array<Promise<void>>,
  waitMs: number
): Promise<void> {
  await Promise.race([
    Promise.allSettled(tasks),
    new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, waitMs)
      timer.unref?.()
    })
  ])
  for (const stream of streams) {
    try {
      (stream as { destroy?: () => void } | null | undefined)?.destroy?.()
    } catch {
      // stream ya cerrado
    }
  }
}

function readStreamLines(
  stream: NodeJS.ReadableStream | null | undefined,
  onLine: (line: string) => void
): Promise<void> {
  if (!stream) return Promise.resolve()
  return (async () => {
    let buffer = ''
    for await (const chunk of stream as AsyncIterable<Buffer | string>) {
      buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      let index: number
      while ((index = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, index)
        buffer = buffer.slice(index + 1)
        onLine(line)
      }
    }
    if (buffer.trim()) onLine(buffer)
  })()
}

export async function runOpencode(options: HarnessRunOptions): Promise<HarnessRunResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_HARNESS_TIMEOUT_MS
  const baseArgs = ['run', '--format', 'json', '--archived', '--standalone', '--agent', OPENCODE_READONLY_AGENT]
  if (options.model) baseArgs.push('--model', options.model)
  const args = [...baseArgs, options.prompt]
  const redactedArgs = [...baseArgs, '<prompt>']

  let finalText = ''
  let sessionId: string | undefined
  let streamError: string | null = null
  let stderr = ''
  const events: HarnessEvent[] = []

  const subprocess = execa('opencode', args, {
    cwd: options.cwd,
    env: filteredEnv(process.env, {
      OPENCODE_CONFIG_CONTENT: buildReadOnlyConfig(),
      OPENCODE_DISABLE_AUTOUPDATE: '1'
    }),
    extendEnv: false,
    shell: false,
    timeout: timeoutMs,
    cancelSignal: options.signal,
    reject: true,
    stripFinalNewline: true,
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024
  })

  const stdoutTask = readStreamLines(subprocess.stdout, (line) => {
    if (!sessionId && line.includes('"sessionID"')) {
      try {
        const parsed = JSON.parse(line) as { sessionID?: string }
        if (parsed.sessionID) sessionId = parsed.sessionID
      } catch {
        // línea no JSON
      }
    }
    const event = parseOpencodeEventLine(line)
    if (!event) return
    events.push(event)
    if (event.type === 'text') finalText = event.text
    if (event.type === 'error') streamError = event.message
    options.onEvent?.(event)
  })
  const stderrTask = readStreamLines(subprocess.stderr, (line) => {
    stderr += `${line}\n`
  })

  try {
    await subprocess
    await settleStreams([subprocess.stdout, subprocess.stderr], [stdoutTask, stderrTask], 2_000)
  } catch (error) {
    await settleStreams([subprocess.stdout, subprocess.stderr], [stdoutTask, stderrTask], 300)
    if (streamError) throw new Error(streamError, { cause: error })

    const err = error as {
      exitCode?: number
      timedOut?: boolean
      isCanceled?: boolean
      code?: string
      name?: string
      stderr?: string
      message?: string
    }
    const aborted = err.isCanceled === true || err.name === 'AbortError' || err.code === 'ABORT_ERR'
    const timedOut = err.timedOut === true
    const exitCode = typeof err.exitCode === 'number' ? err.exitCode : undefined
    const detail = (stderr || err.stderr || '').trim().split('\n').slice(0, 4).join(' · ')
    let reason: string
    if (timedOut) reason = `agotó el tiempo de espera (${Math.round(timeoutMs / 60_000)} min)`
    else if (aborted) reason = 'fue cancelado'
    else if (err.code === 'ENOENT') reason = 'no se encontró el ejecutable en PATH'
    else if (exitCode !== undefined) reason = `terminó con código ${exitCode}`
    else reason = 'no se pudo ejecutar'

    throw new CliError({
      message: `opencode ${reason}${detail ? ` — ${detail}` : ''}`,
      command: 'opencode',
      args: redactedArgs,
      exitCode,
      code: err.code,
      stderr,
      timedOut,
      aborted,
      cause: error
    })
  }

  if (streamError) throw new Error(streamError)

  return {
    text: finalText,
    ...(options.model ? { model: options.model } : {}),
    ...(sessionId ? { sessionId } : {}),
    events
  }
}

export const opencodeHarness: Harness = {
  id: 'opencode',
  name: 'OpenCode',
  run: runOpencode
}

export function getHarness(agent?: string): Harness {
  const id = (agent || 'opencode').trim()
  if (id === 'opencode') return opencodeHarness
  throw new Error(`El agente "${id}" todavía no está soportado. Usa --agent opencode.`)
}
