import { describe, expect, it } from 'vitest'
import {
  OPENCODE_READONLY_AGENT,
  READONLY_PERMISSION_RULES,
  buildReadOnlyConfig,
  evaluatePermission,
  parseOpencodeEventLine
} from '../../server/utils/opencode'

describe('parseOpencodeEventLine', () => {
  it('mapea eventos text, tool_use, step_start y step_finish', () => {
    expect(parseOpencodeEventLine(JSON.stringify({
      type: 'text',
      timestamp: 1,
      sessionID: 'ses_1',
      part: { type: 'text', text: '{"hola":1}' }
    }))).toEqual({ type: 'text', text: '{"hola":1}' })

    expect(parseOpencodeEventLine(JSON.stringify({
      type: 'tool_use',
      part: { type: 'tool', tool: 'read', state: { status: 'completed', title: 'read', input: { path: 'a.ts' } } }
    }))).toEqual({ type: 'tool', tool: 'read', status: 'completed', title: 'read' })

    expect(parseOpencodeEventLine('{"type":"step_start","part":{"type":"step-start"}}')).toEqual({ type: 'step-start' })
    expect(parseOpencodeEventLine('{"type":"step_finish","part":{"type":"step-finish","reason":"stop"}}')).toEqual({
      type: 'step-finish',
      reason: 'stop'
    })
  })

  it('mapea errores con mensaje', () => {
    expect(parseOpencodeEventLine('{"type":"error","error":{"message":"rate limit"}}')).toEqual({
      type: 'error',
      message: 'rate limit'
    })
    expect(parseOpencodeEventLine('{"type":"error","message":"boom"}')).toEqual({ type: 'error', message: 'boom' })
  })

  it('ignora líneas que no son eventos de OpenCode', () => {
    expect(parseOpencodeEventLine('')).toBeNull()
    expect(parseOpencodeEventLine('no es json')).toBeNull()
    expect(parseOpencodeEventLine('{"type":"unknown","part":{}}')).toBeNull()
    expect(parseOpencodeEventLine('{"type":"text","part":{"text":123}}')).toBeNull()
    expect(parseOpencodeEventLine('{"type":"step_start"')).toBeNull()
  })
})

describe('permisos de solo lectura', () => {
  it('permite solo lectura y búsqueda', () => {
    for (const action of ['read', 'glob', 'grep', 'list']) {
      expect(evaluatePermission(READONLY_PERMISSION_RULES, action, 'src/foo.ts')).toBe('allow')
    }
  })

  it('deniega edición, shell, red y cualquier otra acción', () => {
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'edit', 'src/foo.ts')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'write', 'src/foo.ts')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'shell', 'rm -rf /')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'bash', 'echo pwned > shell.txt')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'webfetch', 'https://example.com')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'websearch', 'secretos')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'question', '*')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'subagent', 'build')).toBe('deny')
  })

  it('deniega .env salvo .env.example', () => {
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'read', '.env')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'read', 'config/.env.local')).toBe('deny')
    expect(evaluatePermission(READONLY_PERMISSION_RULES, 'read', '.env.example')).toBe('allow')
  })

  it('buildReadOnlyConfig hace merge solo con permisos y agente propio, sin tocar modelo/proveedor', () => {
    const config = JSON.parse(buildReadOnlyConfig()) as {
      $schema: string
      agents: Record<string, { mode: string, permissions: unknown[] }>
      permissions: unknown[]
      model?: unknown
      provider?: unknown
    }

    expect(config.$schema).toBe('https://opencode.ai/config.json')
    expect(config.agents[OPENCODE_READONLY_AGENT]).toBeDefined()
    expect(config.agents[OPENCODE_READONLY_AGENT]!.permissions).toEqual(READONLY_PERMISSION_RULES)
    expect(config.permissions).toEqual(READONLY_PERMISSION_RULES)
    expect(config.model).toBeUndefined()
    expect(config.provider).toBeUndefined()
  })
})
