import { execa } from 'execa'

/**
 * Ejecución de binarios externos (`gh`, `git`, `opencode`) siempre con
 * argumentos en array y `shell: false`. Nunca se interpola texto en un shell.
 */

export class CliError extends Error {
  readonly command: string
  readonly args: readonly string[]
  readonly exitCode: number | undefined
  readonly code: string | undefined
  readonly stderr: string
  readonly timedOut: boolean
  readonly aborted: boolean

  constructor(init: {
    message: string
    command: string
    args: readonly string[]
    exitCode?: number
    code?: string
    stderr?: string
    timedOut?: boolean
    aborted?: boolean
    cause?: unknown
  }) {
    super(init.message, { cause: init.cause })
    this.name = 'CliError'
    this.command = init.command
    this.args = init.args
    this.exitCode = init.exitCode
    this.code = init.code
    this.stderr = init.stderr ?? ''
    this.timedOut = init.timedOut ?? false
    this.aborted = init.aborted ?? false
  }
}

/** `true` si el binario no existe o no es ejecutable en el PATH. */
export function isMissingBinary(error: unknown): boolean {
  if (!(error instanceof CliError)) return false
  if (error.code === 'ENOENT' || error.code === 'EACCES') return true
  const cause = error.cause as { code?: string } | undefined
  return cause?.code === 'ENOENT' || cause?.code === 'EACCES'
}

export interface RunCliOptions {
  cwd?: string
  /** Milisegundos antes de matar el proceso. */
  timeout?: number
  /** Variables extra que se fusionan sobre el entorno filtrado. */
  env?: NodeJS.ProcessEnv
  input?: string
  signal?: AbortSignal
  maxBuffer?: number
}

export interface CliResult {
  command: string
  args: readonly string[]
  stdout: string
  stderr: string
  exitCode: number
}

/**
 * Lista blanca de variables de entorno. Fuera quedan tokens y credenciales
 * (GH_TOKEN, GITHUB_TOKEN, OPENAI_API_KEY, …): un hijo nunca las hereda por defecto.
 */
const BASE_ENV_KEYS = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TMPDIR',
  'TERM',
  'COLORTERM',
  'NO_COLOR',
  'CI',
  'SSH_AUTH_SOCK',
  'XDG_CONFIG_HOME',
  'XDG_CACHE_HOME',
  'XDG_DATA_HOME',
  'XDG_STATE_HOME',
  // Windows
  'SystemRoot',
  'SYSTEMROOT',
  'ComSpec',
  'COMSPEC',
  'PATHEXT',
  'APPDATA',
  'LOCALAPPDATA',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'PROGRAMFILES',
  'PROGRAMDATA'
] as const

export function filteredEnv(base: NodeJS.ProcessEnv, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const key of BASE_ENV_KEYS) {
    const value = base[key]
    if (value !== undefined) env[key] = value
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) env[key] = value
  }
  return env
}

export function toCliError(error: unknown, command: string, args: readonly string[]): CliError {
  if (error instanceof CliError) return error

  const err = error as {
    exitCode?: number
    stderr?: string
    shortMessage?: string
    message?: string
    timedOut?: boolean
    isCanceled?: boolean
    code?: string
  }

  const stderr = typeof err.stderr === 'string' ? err.stderr.trim() : ''
  const timedOut = err.timedOut === true || err.code === 'ETIMEDOUT'
  const aborted = err.isCanceled === true || err.code === 'ABORT_ERR'
  const code = typeof err.code === 'string' ? err.code : undefined

  let message: string
  if (err.code === 'ENOENT' || err.code === 'EACCES') {
    message = `No se encontró el binario "${command}" en PATH`
  } else if (timedOut) {
    message = `${command} agotó el tiempo de espera`
  } else if (aborted) {
    message = `${command} fue cancelado`
  } else {
    const detail = stderr || err.shortMessage || err.message || 'error desconocido'
    message = `${command} terminó con código ${err.exitCode ?? '?'}: ${detail}`
  }

  return new CliError({
    message,
    command,
    args,
    exitCode: err.exitCode,
    code,
    stderr,
    timedOut,
    aborted,
    cause: error
  })
}

export async function runCli(
  command: string,
  args: readonly string[] = [],
  options: RunCliOptions = {}
): Promise<CliResult> {
  const {
    cwd,
    timeout = 30_000,
    env,
    input,
    signal,
    maxBuffer = 16 * 1024 * 1024
  } = options

  try {
    const result = await execa(command, [...args], {
      cwd,
      timeout,
      env: filteredEnv(process.env, env),
      extendEnv: false,
      shell: false,
      input,
      cancelSignal: signal,
      maxBuffer,
      reject: true,
      stripFinalNewline: true,
      windowsHide: true
    })
    return {
      command,
      args,
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode ?? 0
    }
  } catch (error) {
    throw toCliError(error, command, args)
  }
}
