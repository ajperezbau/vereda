import { describe, expect, it } from 'vitest'
import { CliError, filteredEnv, isMissingBinary, runCli } from '../../server/utils/runCli'

describe('filteredEnv', () => {
  it('no hereda tokens ni credenciales', () => {
    const env = filteredEnv({
      PATH: '/usr/bin',
      HOME: '/home/me',
      GH_TOKEN: 'secret',
      GITHUB_TOKEN: 'secret',
      OPENAI_API_KEY: 'secret'
    })
    expect(env.PATH).toBe('/usr/bin')
    expect(env.HOME).toBe('/home/me')
    expect(env.GH_TOKEN).toBeUndefined()
    expect(env.GITHUB_TOKEN).toBeUndefined()
    expect(env.OPENAI_API_KEY).toBeUndefined()
  })

  it('fusiona variables extra explícitas', () => {
    const env = filteredEnv({ PATH: '/usr/bin', GH_TOKEN: 'secret' }, { GH_TOKEN: 'explicit' })
    // base trae GH_TOKEN pero no está en la lista blanca: no pasa
    expect(env.GH_TOKEN).toBe('explicit')
  })
})

describe('runCli', () => {
  it('pasa los argumentos en array sin pasar por una shell', async () => {
    const tricky = 'a; touch should-not-exist && echo $HOME'
    const result = await runCli(process.execPath, [
      '-e',
      'console.log(JSON.stringify(process.argv.slice(1)))',
      tricky
    ])
    expect(JSON.parse(result.stdout)).toEqual([tricky])
  })

  it('devuelve stdout y exitCode 0', async () => {
    const result = await runCli(process.execPath, ['-e', 'console.log("hola")'])
    expect(result.stdout).toBe('hola')
    expect(result.exitCode).toBe(0)
  })

  it('lanza CliError con el código de salida si el comando falla', async () => {
    const error = await runCli(process.execPath, ['-e', 'console.error("boom"); process.exit(3)'])
      .then(() => null, (e: unknown) => e)
    expect(error).toBeInstanceOf(CliError)
    expect((error as CliError).exitCode).toBe(3)
    expect((error as CliError).stderr).toContain('boom')
  })

  it('marca timedOut al agotar el timeout', async () => {
    const started = Date.now()
    const error = await runCli(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { timeout: 150 })
      .then(() => null, (e: unknown) => e)
    expect(error).toBeInstanceOf(CliError)
    expect((error as CliError).timedOut).toBe(true)
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('cancela el proceso con AbortSignal', async () => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 100)
    const started = Date.now()
    const error = await runCli(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], {
      signal: controller.signal
    }).then(() => null, (e: unknown) => e)
    expect(error).toBeInstanceOf(CliError)
    expect((error as CliError).aborted).toBe(true)
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('detecta binarios inexistentes', async () => {
    const error = await runCli('vereda-binario-que-no-existe-xyz').then(() => null, (e: unknown) => e)
    expect(error).toBeInstanceOf(CliError)
    expect(isMissingBinary(error)).toBe(true)
  })
})
