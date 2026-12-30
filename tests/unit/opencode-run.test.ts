import { describe, expect, it } from 'vitest'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runOpencode } from '../../server/utils/opencode'
import { CliError } from '../../server/utils/runCli'
import type { HarnessEvent } from '../../server/utils/harness'

const originalPath = process.env.PATH
const originalConfig = process.env.OPENCODE_CONFIG_CONTENT
const originalSession = process.env.OPENCODE_SESSION_ID
const originalGhToken = process.env.GH_TOKEN

async function withStub(
  script: string,
  fn: (dir: string) => Promise<void>
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'vereda-oc-stub-'))
  const binDir = join(dir, 'bin')
  await mkdir(binDir, { recursive: true })
  const stub = join(binDir, 'opencode')
  await writeFile(stub, script.replaceAll('__DIR__', dir))
  await chmod(stub, 0o755)
  process.env.PATH = `${binDir}:${originalPath}`
  try {
    await fn(dir)
  } finally {
    process.env.PATH = originalPath
    if (originalConfig === undefined) delete process.env.OPENCODE_CONFIG_CONTENT
    else process.env.OPENCODE_CONFIG_CONTENT = originalConfig
    if (originalSession === undefined) delete process.env.OPENCODE_SESSION_ID
    else process.env.OPENCODE_SESSION_ID = originalSession
    if (originalGhToken === undefined) delete process.env.GH_TOKEN
    else process.env.GH_TOKEN = originalGhToken
    await rm(dir, { recursive: true, force: true })
  }
}

describe('runOpencode con stub en PATH', () => {
  it('hace streaming de eventos, usa el último texto y pasa flags sin --auto', async () => {
    const script = `#!/bin/sh
printf '%s\\n' "$@" > "__DIR__/args.txt"
echo 'ruido no json'
echo '{"type":"step_start","timestamp":1,"sessionID":"ses_stub","part":{"type":"step-start"}}'
echo '{"type":"tool_use","timestamp":2,"sessionID":"ses_stub","part":{"type":"tool","tool":"read","state":{"status":"completed","title":"read"}}}'
sleep 0.05
echo '{"type":"text","timestamp":3,"sessionID":"ses_stub","part":{"type":"text","text":"primero"}}'
echo '{"type":"text","timestamp":4,"sessionID":"ses_stub","part":{"type":"text","text":"{\\"ok\\":true}"}}'
echo '{"type":"step_finish","timestamp":5,"sessionID":"ses_stub","part":{"type":"step-finish","reason":"stop"}}'
`
    await withStub(script, async (dir) => {
      const seen: HarnessEvent[] = []
      const result = await runOpencode({
        cwd: dir,
        prompt: 'PROMPT DE PRUEBA',
        model: 'provider/model#variant',
        onEvent: event => seen.push(event)
      })

      expect(result.text).toBe('{"ok":true}')
      expect(result.sessionId).toBe('ses_stub')
      expect(result.model).toBe('provider/model#variant')
      expect(result.events.map(event => event.type)).toEqual(['step-start', 'tool', 'text', 'text', 'step-finish'])
      expect(seen).toHaveLength(5)

      const args = (await readFile(join(dir, 'args.txt'), 'utf8')).split('\n')
      expect(args).toEqual(expect.arrayContaining([
        'run', '--format', 'json', '--archived', '--standalone',
        '--agent', 'vereda-readonly', '--model', 'provider/model#variant', 'PROMPT DE PRUEBA'
      ]))
      expect(args).not.toContain('--auto')
    })
  })

  it('pasa la config de solo lectura y no hereda sesión de OpenCode ni tokens', async () => {
    const script = `#!/bin/sh
printf '%s\\n' "$OPENCODE_CONFIG_CONTENT" > "__DIR__/env-config.json"
printf '%s\\n' "\${OPENCODE_SESSION_ID:-none}" > "__DIR__/env-session.txt"
printf '%s\\n' "\${GH_TOKEN:-none}" > "__DIR__/env-gh.txt"
echo '{"type":"text","timestamp":1,"sessionID":"s","part":{"type":"text","text":"ok"}}'
`
    process.env.OPENCODE_SESSION_ID = 'ses_padre'
    process.env.GH_TOKEN = 'token-secreto'
    process.env.OPENCODE_CONFIG_CONTENT = '{"model":"otro/modelo"}'

    await withStub(script, async (dir) => {
      const result = await runOpencode({ cwd: dir, prompt: 'hola' })
      expect(result.text).toBe('ok')

      const config = JSON.parse(await readFile(join(dir, 'env-config.json'), 'utf8')) as {
        agents: Record<string, unknown>
        permissions: Array<{ action: string, effect: string }>
        model?: unknown
      }
      expect(config.agents['vereda-readonly']).toBeDefined()
      expect(config.permissions.some(rule => rule.action === '*' && rule.effect === 'deny')).toBe(true)
      expect(config.model).toBeUndefined()
      expect(await readFile(join(dir, 'env-session.txt'), 'utf8')).toBe('none\n')
      expect(await readFile(join(dir, 'env-gh.txt'), 'utf8')).toBe('none\n')
    })
  })

  it('mapea exit 1 a CliError con stderr y sin el prompt en los args', async () => {
    const script = `#!/bin/sh
echo 'fallo grave de prueba' >&2
exit 1
`
    await withStub(script, async (dir) => {
      const error = await runOpencode({
        cwd: dir,
        prompt: 'PROMPT SECRETO QUE NO DEBE APARECER EN EL ERROR'
      }).then(() => null, (e: unknown) => e)

      expect(error).toBeInstanceOf(CliError)
      const cliError = error as CliError
      expect(cliError.exitCode).toBe(1)
      expect(cliError.timedOut).toBe(false)
      expect(cliError.message).toContain('código 1')
      expect(cliError.message).toContain('fallo grave de prueba')
      expect(cliError.message).not.toContain('PROMPT SECRETO')
      expect(cliError.args.at(-1)).toBe('<prompt>')
    })
  })

  it('marca timedOut cuando el agente agota el tiempo', async () => {
    const script = `#!/bin/sh
exec sleep 5
`
    await withStub(script, async (dir) => {
      const started = Date.now()
      const error = await runOpencode({
        cwd: dir,
        prompt: 'hola',
        timeoutMs: 150
      }).then(() => null, (e: unknown) => e)

      expect(error).toBeInstanceOf(CliError)
      expect((error as CliError).timedOut).toBe(true)
      expect((error as CliError).message).toContain('tiempo de espera')
      expect(Date.now() - started).toBeLessThan(3000)
    })
  })

  it('detecta la ausencia del binario opencode', async () => {
    const emptyDir = await mkdtemp(join(tmpdir(), 'vereda-oc-empty-'))
    try {
      process.env.PATH = emptyDir
      const error = await runOpencode({ cwd: emptyDir, prompt: 'hola' }).then(() => null, (e: unknown) => e)
      expect(error).toBeInstanceOf(CliError)
      expect((error as CliError).message).toContain('no se encontró el ejecutable')
      expect((error as CliError).code).toBe('ENOENT')
    } finally {
      process.env.PATH = originalPath
      await rm(emptyDir, { recursive: true, force: true })
    }
  })
})
