import { MIN_NODE_VERSION, preflightSchema, SUPPORTED_OPENCODE_MAJOR, type PreflightCheck, type PreflightResult } from '../../shared/schema'
import { isMissingBinary } from './runCli'
import { ghAuthStatus, ghVersion } from './gh'
import { gitVersion } from './git'
import { probeOpencode } from './opencode'

export interface PreflightProbes {
  nodeVersion: string
  gitVersion: () => Promise<string>
  ghVersion: () => Promise<string>
  ghAuthStatus: () => Promise<{ authenticated: boolean, hosts: string[] }>
  probeOpencode: () => Promise<{
    installed: boolean
    version?: string
    compatible: boolean
    authenticated?: boolean
    error?: string
  }>
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map(p => Number.parseInt(p, 10) || 0)
  const pb = b.split(/[.-]/).map(p => Number.parseInt(p, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

function describeError(error: unknown): string {
  if (isMissingBinary(error)) return 'no está instalado o no está en el PATH'
  return error instanceof Error ? error.message : String(error)
}

export const defaultProbes: PreflightProbes = {
  nodeVersion: process.version.replace(/^v/, ''),
  gitVersion,
  ghVersion,
  ghAuthStatus,
  probeOpencode
}

export async function collectPreflight(probes: Partial<PreflightProbes> = {}): Promise<PreflightResult> {
  const p: PreflightProbes = { ...defaultProbes, ...probes }
  const checks: PreflightCheck[] = []

  // Node
  const nodeOk = compareVersions(p.nodeVersion, MIN_NODE_VERSION) >= 0
  checks.push({
    id: 'node',
    label: 'Node.js',
    version: p.nodeVersion,
    status: nodeOk ? 'ok' : 'error',
    detail: nodeOk ? undefined : `Se requiere Node ≥ ${MIN_NODE_VERSION}.`,
    help: nodeOk ? undefined : 'Actualiza Node.js (https://nodejs.org) y vuelve a arrancar.'
  })

  // git
  try {
    const version = await p.gitVersion()
    checks.push({ id: 'git', label: 'git', version, status: 'ok' })
  } catch (error) {
    checks.push({
      id: 'git',
      label: 'git',
      status: 'error',
      detail: describeError(error),
      help: 'Instala git (https://git-scm.com) y asegúrate de que está en el PATH.'
    })
  }

  // gh
  let ghOk = false
  try {
    const version = await p.ghVersion()
    ghOk = true
    checks.push({ id: 'gh', label: 'GitHub CLI', version, status: 'ok' })
  } catch (error) {
    checks.push({
      id: 'gh',
      label: 'GitHub CLI',
      status: 'error',
      detail: describeError(error),
      help: 'Instala gh desde https://cli.github.com y ejecuta `gh auth login`.'
    })
  }

  // gh auth
  if (ghOk) {
    try {
      const auth = await p.ghAuthStatus()
      checks.push({
        id: 'gh-auth',
        label: 'Sesión de gh',
        status: auth.authenticated ? 'ok' : 'error',
        detail: auth.authenticated
          ? (auth.hosts.length ? `Cuentas: ${auth.hosts.join(', ')}` : 'Autenticado')
          : 'Sin ninguna cuenta autenticada.',
        help: auth.authenticated ? undefined : 'Ejecuta `gh auth login` en tu terminal.'
      })
    } catch (error) {
      checks.push({
        id: 'gh-auth',
        label: 'Sesión de gh',
        status: 'error',
        detail: describeError(error),
        help: 'Ejecuta `gh auth login` en tu terminal.'
      })
    }
  }

  // opencode
  try {
    const probe = await p.probeOpencode()
    if (!probe.installed) {
      checks.push({
        id: 'opencode',
        label: 'OpenCode',
        status: 'error',
        detail: probe.error ?? 'No se encontró opencode.',
        help: 'Instala OpenCode 2.x y ejecuta `opencode auth login` si aún no tienes sesión.'
      })
    } else if (!probe.compatible) {
      checks.push({
        id: 'opencode',
        label: 'OpenCode',
        version: probe.version,
        status: 'warn',
        detail: `Versión detectada ${probe.version ?? '?'}; esta herramienta apunta a OpenCode ${SUPPORTED_OPENCODE_MAJOR}.x y puede fallar con otras versiones.`,
        help: 'Actualiza OpenCode a la versión 2.x.'
      })
    } else {
      checks.push({
        id: 'opencode',
        label: 'OpenCode',
        version: probe.version,
        status: probe.authenticated === false ? 'warn' : 'ok',
        detail: probe.authenticated === false
          ? 'Instalado, pero no se detectó ninguna sesión/configuración de proveedor.'
          : probe.authenticated ? 'Sesión detectada' : undefined,
        help: probe.authenticated === false
          ? 'Ejecuta `opencode auth login` o configura un proveedor antes de generar guías.'
          : undefined
      })
    }
  } catch (error) {
    checks.push({
      id: 'opencode',
      label: 'OpenCode',
      status: 'error',
      detail: describeError(error)
    })
  }

  const result: PreflightResult = {
    ok: checks.every(c => c.status !== 'error'),
    checks,
    collectedAt: new Date().toISOString()
  }
  return preflightSchema.parse(result)
}

export function formatPreflight(preflight: PreflightResult, color = false): string {
  const paint = (code: string, text: string) => color ? `\u001B[${code}m${text}\u001B[0m` : text
  const lines = preflight.checks.map((check) => {
    const mark = check.status === 'ok'
      ? paint('32', '✔')
      : check.status === 'warn' ? paint('33', '!') : paint('31', '✖')
    const version = check.version ? ` ${check.version}` : ''
    const detail = check.detail ? ` — ${check.detail}` : ''
    return `  ${mark} ${check.label}${version}${detail}`
  })
  const header = preflight.ok
    ? paint('32', '✔ Preflight OK')
    : paint('31', '✖ Preflight con errores')
  return [header, ...lines].join('\n')
}
