import { describe, expect, it } from 'vitest'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { setup, $fetch } from '@nuxt/test-utils/e2e'
import { preflightSchema } from '../../shared/schema'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

await setup({
  rootDir,
  server: true,
  build: true
})

describe('API', () => {
  it('GET /api/health responde con nombre y versión', async () => {
    const res = await $fetch<{ ok: boolean, name: string, version: string }>('/api/health')
    expect(res.ok).toBe(true)
    expect(res.name).toBe('Vereda')
    expect(res.version).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('GET /api/preflight devuelve la forma esperada', async () => {
    const res = await $fetch('/api/preflight')
    const parsed = preflightSchema.parse(res)
    expect(parsed.checks.map(c => c.id)).toEqual(['node', 'git', 'gh', 'gh-auth', 'opencode'])
    expect(typeof parsed.ok).toBe('boolean')
  })

  it('GET /api/preflight?format=text devuelve texto legible', async () => {
    const res = await $fetch<string>('/api/preflight?format=text', { responseType: 'text' })
    expect(res).toContain('Preflight')
    expect(res).toContain('OpenCode')
  })
})
