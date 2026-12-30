import { describe, expect, it } from 'vitest'
import { collectPreflight, formatPreflight, type PreflightProbes } from '../../server/utils/preflight'
import { CliError } from '../../server/utils/runCli'

function okProbes(overrides: Partial<PreflightProbes> = {}): Partial<PreflightProbes> {
  return {
    nodeVersion: '24.0.0',
    gitVersion: async () => '2.43.0',
    ghVersion: async () => '2.100.0',
    ghAuthStatus: async () => ({ authenticated: true, hosts: ['github.com'] }),
    probeOpencode: async () => ({ installed: true, version: '2.7.0', compatible: true, authenticated: true }),
    ...overrides
  }
}

describe('collectPreflight', () => {
  it('todo OK', async () => {
    const result = await collectPreflight(okProbes())
    expect(result.ok).toBe(true)
    expect(result.checks.map(c => c.id)).toEqual(['node', 'git', 'gh', 'gh-auth', 'opencode'])
    expect(result.checks.every(c => c.status === 'ok')).toBe(true)
  })

  it('gh sin autenticar es error con ayuda accionable', async () => {
    const result = await collectPreflight(okProbes({
      ghAuthStatus: async () => ({ authenticated: false, hosts: [] })
    }))
    expect(result.ok).toBe(false)
    const check = result.checks.find(c => c.id === 'gh-auth')
    expect(check).toMatchObject({ status: 'error' })
    expect(check?.help).toContain('gh auth login')
  })

  it('gh ausente es error y no intenta comprobar su sesión', async () => {
    const result = await collectPreflight(okProbes({
      ghVersion: async () => {
        throw new CliError({ message: 'No se encontró el binario "gh" en PATH', command: 'gh', args: [], code: 'ENOENT' })
      }
    }))
    expect(result.ok).toBe(false)
    expect(result.checks.find(c => c.id === 'gh')?.status).toBe('error')
    expect(result.checks.find(c => c.id === 'gh-auth')).toBeUndefined()
  })

  it('opencode ausente es error', async () => {
    const result = await collectPreflight(okProbes({
      probeOpencode: async () => ({ installed: false, compatible: false, error: 'No se encontró `opencode` en el PATH.' })
    }))
    expect(result.ok).toBe(false)
    expect(result.checks.find(c => c.id === 'opencode')).toMatchObject({
      status: 'error',
      detail: 'No se encontró `opencode` en el PATH.'
    })
  })

  it('opencode de otra major es aviso, no error', async () => {
    const result = await collectPreflight(okProbes({
      probeOpencode: async () => ({ installed: true, version: '1.2.0', compatible: false, authenticated: true })
    }))
    expect(result.ok).toBe(true)
    expect(result.checks.find(c => c.id === 'opencode')?.status).toBe('warn')
  })

  it('opencode sin sesión es aviso', async () => {
    const result = await collectPreflight(okProbes({
      probeOpencode: async () => ({ installed: true, version: '2.7.0', compatible: true, authenticated: false })
    }))
    expect(result.ok).toBe(true)
    expect(result.checks.find(c => c.id === 'opencode')?.status).toBe('warn')
  })

  it('Node antiguo es error', async () => {
    const result = await collectPreflight(okProbes({ nodeVersion: '20.11.0' }))
    expect(result.ok).toBe(false)
    expect(result.checks.find(c => c.id === 'node')?.status).toBe('error')
  })
})

describe('formatPreflight', () => {
  it('formatea checks con marcas legibles', async () => {
    const result = await collectPreflight(okProbes({
      probeOpencode: async () => ({ installed: false, compatible: false, error: 'no está' })
    }))
    const text = formatPreflight(result)
    expect(text).toContain('Preflight con errores')
    expect(text).toContain('OpenCode')
    expect(text).toContain('✖')
    expect(text).not.toContain('\u001B[')
  })
})
