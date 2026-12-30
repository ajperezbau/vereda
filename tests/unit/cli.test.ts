import { describe, expect, it } from 'vitest'
import { execa } from 'execa'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const bin = resolve(root, 'bin/vereda.mjs')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as { version: string }

function run(args: string[]) {
  return execa(process.execPath, [bin, ...args], { cwd: root, reject: false })
}

describe('bin/vereda.mjs', () => {
  it('--version imprime la versión del paquete', async () => {
    const result = await run(['--version'])
    expect(result.exitCode).toBe(0)
    expect(result.stdout.trim()).toBe(pkg.version)
  })

  it('--help documenta las opciones', async () => {
    const result = await run(['--help'])
    expect(result.exitCode).toBe(0)
    for (const flag of ['--port', '--no-open', '--agent', '--model', '--version']) {
      expect(result.stdout).toContain(flag)
    }
  })

  it('rechaza puertos inválidos con error claro', async () => {
    const result = await run(['--port', '99999'])
    expect(result.exitCode).toBe(2)
    expect(result.stderr).toContain('entre 1 y 65535')
  })

  it('rechaza opciones y agentes desconocidos', async () => {
    const unknown = await run(['--wat'])
    expect(unknown.exitCode).toBe(2)
    expect(unknown.stderr).toContain('Opción desconocida')

    const agent = await run(['--agent', 'chatgpt'])
    expect(agent.exitCode).toBe(2)
    expect(agent.stderr).toContain('Agente no soportado')
  })
})
