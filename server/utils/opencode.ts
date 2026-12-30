import { SUPPORTED_OPENCODE_MAJOR } from '../../shared/schema'
import { isMissingBinary, runCli } from './runCli'

/**
 * Fase 0: detección de OpenCode y su sesión para el preflight. El harness
 * completo (`opencode run --format json …` en modo solo lectura) llega en la fase 2.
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
