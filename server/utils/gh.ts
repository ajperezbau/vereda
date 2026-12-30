import { CliError, isMissingBinary, runCli, type CliResult, type RunCliOptions } from './runCli'

/**
 * Wrapper de `gh`. Fase 0: versión y estado de autenticación para el preflight
 * y mapeo de errores reutilizable por los endpoints de la fase 1.
 */

export type GhErrorCode = 'not-installed' | 'not-authenticated' | 'rate-limit' | 'not-found' | 'network' | 'unknown'

export class GhError extends Error {
  readonly code: GhErrorCode
  readonly status?: number

  constructor(code: GhErrorCode, message: string, options: { status?: number, cause?: unknown } = {}) {
    super(message, { cause: options.cause })
    this.name = 'GhError'
    this.code = code
    this.status = options.status
  }
}

export function toGhError(error: unknown): GhError {
  if (error instanceof GhError) return error
  if (!(error instanceof CliError)) {
    return new GhError('unknown', error instanceof Error ? error.message : String(error), { cause: error })
  }

  if (isMissingBinary(error)) {
    return new GhError('not-installed', 'No se encontró `gh` en el PATH. Instálalo desde https://cli.github.com y vuelve a intentarlo.', { cause: error })
  }

  const text = `${error.stderr}\n${error.message}`.toLowerCase()

  if (text.includes('not logged into any github hosts') || text.includes('gh auth login') || text.includes('bad credentials')) {
    return new GhError('not-authenticated', 'gh no está autenticado. Ejecuta `gh auth login`.', { cause: error })
  }
  if (text.includes('rate limit') || text.includes('api rate limit exceeded')) {
    return new GhError('rate-limit', 'Se alcanzó el límite de peticiones de la API de GitHub. Espera unos minutos e inténtalo de nuevo.', { cause: error })
  }
  if (text.includes('could not resolve to a pullrequest') || text.includes('not found') || error.exitCode === 4) {
    return new GhError('not-found', 'No se encontró la PR indicada (revisa repositorio y número).', { cause: error })
  }
  if (error.timedOut || text.includes('timeout') || text.includes('tiempo de espera agotado') || text.includes('econnrefused') || text.includes('enotfound')) {
    return new GhError('network', 'No se pudo conectar con GitHub. Revisa tu conexión e inténtalo de nuevo.', { cause: error })
  }
  return new GhError('unknown', error.message, { cause: error })
}

export function gh(args: readonly string[], options: RunCliOptions = {}): Promise<CliResult> {
  return runCli('gh', args, { timeout: 30_000, ...options }).catch((error) => {
    throw toGhError(error)
  })
}

export async function ghVersion(): Promise<string> {
  const { stdout } = await gh(['--version'])
  // "gh version 2.100.0 (2026-09-03)"
  const match = /gh version (\S+)/.exec(stdout)
  return match?.[1] ?? stdout.split('\n')[0]?.trim() ?? ''
}

export interface GhAuthStatus {
  authenticated: boolean
  hosts: string[]
  raw: string
}

/**
 * `gh auth status` devuelve exit 1 cuando no hay ninguna sesión, y escribe el
 * detalle en stderr; en éxito puede escribir en ambos flujos.
 */
export async function ghAuthStatus(): Promise<GhAuthStatus> {
  try {
    const result = await runCli('gh', ['auth', 'status'], { timeout: 15_000 })
    return parseGhAuthStatus(`${result.stdout}\n${result.stderr}`, true)
  } catch (error) {
    if (error instanceof CliError) {
      if (error.exitCode === undefined) throw toGhError(error)
      return parseGhAuthStatus(`${error.stderr}\n${error.message}`, false)
    }
    throw toGhError(error)
  }
}

export function parseGhAuthStatus(output: string, exitOk: boolean): GhAuthStatus {
  const hosts = [...output.matchAll(/Logged in to (\S+)/g)].map(m => m[1]!.replace(/\.$/, ''))
  const authenticated = exitOk && hosts.length > 0
  return { authenticated, hosts, raw: output.trim() }
}
