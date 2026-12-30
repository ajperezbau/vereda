import { describe, expect, it } from 'vitest'
import { CliError } from '../../server/utils/runCli'
import { toGhError, parseGhAuthStatus } from '../../server/utils/gh'
import { isCompatibleVersion, parseVersion } from '../../server/utils/opencode'

function cliError(overrides: Partial<ConstructorParameters<typeof CliError>[0]>) {
  return new CliError({
    message: 'gh falló',
    command: 'gh',
    args: [],
    ...overrides
  })
}

describe('toGhError', () => {
  it('mapea falta de autenticación', () => {
    const error = toGhError(cliError({
      exitCode: 1,
      stderr: 'You are not logged into any GitHub hosts. To log in, run: gh auth login'
    }))
    expect(error.code).toBe('not-authenticated')
  })

  it('mapea rate limit', () => {
    const error = toGhError(cliError({ exitCode: 1, stderr: 'API rate limit exceeded for user ID 1.' }))
    expect(error.code).toBe('rate-limit')
  })

  it('mapea PR no encontrada', () => {
    const error = toGhError(cliError({ exitCode: 1, stderr: 'Could not resolve to a PullRequest with the number of 999.' }))
    expect(error.code).toBe('not-found')
  })

  it('mapea binario ausente', () => {
    const error = toGhError(cliError({ code: 'ENOENT', message: 'No se encontró el binario "gh" en PATH' }))
    expect(error.code).toBe('not-installed')
  })

  it('mapea errores de red', () => {
    const error = toGhError(cliError({ timeout: undefined, timedOut: true, message: 'gh agotó el tiempo de espera' }))
    expect(error.code).toBe('network')
  })
})

describe('parseGhAuthStatus', () => {
  it('extrae los hosts autenticados', () => {
    const output = `github.com
  ✓ Logged in to github.com account ajperez (keyring)
  - Active account: true`
    expect(parseGhAuthStatus(output, true)).toMatchObject({
      authenticated: true,
      hosts: ['github.com']
    })
  })

  it('no autenticado si el comando falla o no hay hosts', () => {
    expect(parseGhAuthStatus('You are not logged into any GitHub hosts.', false).authenticated).toBe(false)
    expect(parseGhAuthStatus('', true).authenticated).toBe(false)
  })
})

describe('opencode: versión', () => {
  it('extrae la versión del stdout', () => {
    expect(parseVersion('opencode v2.7.0')).toBe('2.7.0')
    expect(parseVersion('2.7.0')).toBe('2.7.0')
    expect(parseVersion('sin versión')).toBeUndefined()
  })

  it('solo acepta la major soportada (2.x)', () => {
    expect(isCompatibleVersion('2.7.0')).toBe(true)
    expect(isCompatibleVersion('2.0.1')).toBe(true)
    expect(isCompatibleVersion('1.9.0')).toBe(false)
    expect(isCompatibleVersion('3.0.0')).toBe(false)
  })
})
