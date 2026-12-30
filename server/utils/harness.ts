/** Interfaz común para agentes CLI (OpenCode ahora; Cursor/Claude/Codex en fases futuras). */

export type HarnessEvent = { type: 'text', text: string } | { type: 'tool', tool: string, status: string, title?: string } | { type: 'step-start' } | { type: 'step-finish', reason?: string } | { type: 'error', message: string }

export interface HarnessRunOptions {
  cwd: string
  prompt: string
  model?: string
  timeoutMs?: number
  signal?: AbortSignal
  onEvent?: (event: HarnessEvent) => void
}

export interface HarnessRunResult {
  /** Último texto emitido por el agente (la respuesta final). */
  text: string
  model?: string
  sessionId?: string
  events: HarnessEvent[]
}

export interface Harness {
  readonly id: string
  readonly name: string
  run(options: HarnessRunOptions): Promise<HarnessRunResult>
}

export const DEFAULT_HARNESS_TIMEOUT_MS = 15 * 60 * 1000
