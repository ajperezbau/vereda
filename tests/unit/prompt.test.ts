import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildContextMd,
  buildGuidePrompt,
  buildHarnessMessage,
  buildRepairPrompt,
  writePrTourFiles
} from '../../server/utils/prompt'
import { samplePromptInput } from '../helpers/prompt-fixture'

describe('buildGuidePrompt', () => {
  it('incluye reglas, esquema, metadatos y rangos por hunk', () => {
    const prompt = buildGuidePrompt(samplePromptInput())
    expect(prompt).toContain('Solo lectura')
    expect(prompt).toContain('"stops"')
    expect(prompt).toContain('"excerpts"')
    expect(prompt).toContain('"tests"')
    expect(prompt).toContain('Archivos de test cambiados en la PR')
    expect(prompt).toContain('tests[]')
    expect(prompt).toContain('forExcerpt')
    expect(prompt).toContain('- src/a.ts (modificado, +2 −1): hunk 1: old 1–3, new 1–4')
    expect(prompt).toContain('Head SHA: abcdef1234567890abcdef1234567890abcdef12')
    expect(prompt).toContain('Cambiar cálculo de b')
    expect(prompt).toContain('.pr-tour/diff.patch')
    expect(prompt).toContain('de 3 a 25 líneas')
  })
})

describe('buildContextMd', () => {
  it('resume metadatos, commits, archivos e hilos', () => {
    const md = buildContextMd(samplePromptInput())
    expect(md).toContain('PR: #42 — Cambiar cálculo de b')
    expect(md).toContain('feat: calcular b')
    expect(md).toContain('| `src/a.ts` | modificado | 2 | 1 |')
    expect(md).toContain('@tomas (abierto): ¿Por qué cambia b?')
    expect(md).toContain('Ajusta el valor de b y añade c.')
  })
})

describe('buildRepairPrompt', () => {
  it('incluye el motivo del error, la salida anterior y las instrucciones originales', () => {
    const prompt = buildRepairPrompt('PROMPT ORIGINAL', 'faltan extractos válidos', '{"stops": []}')
    expect(prompt).toContain('faltan extractos válidos')
    expect(prompt).toContain('{"stops": []}')
    expect(prompt).toContain('PROMPT ORIGINAL')
    expect(prompt).toContain('ÚNICAMENTE con el objeto JSON')
  })

  it('recorta salidas muy largas', () => {
    const prompt = buildRepairPrompt('P', 'error', 'x'.repeat(10_000))
    expect(prompt).toContain('…(recortado)')
    expect(prompt.length).toBeLessThan(6_000)
  })
})

describe('buildHarnessMessage', () => {
  it('pasa el prompt directo si cabe y delega en .pr-tour/prompt.md si es enorme', () => {
    expect(buildHarnessMessage('hola')).toBe('hola')
    const huge = buildHarnessMessage('x'.repeat(70_000))
    expect(huge).toContain('.pr-tour/prompt.md')
    expect(huge.length).toBeLessThan(1_000)
  })
})

describe('writePrTourFiles', () => {
  it('escribe prompt.md, diff.patch, context.md y retry opcional', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vereda-prtour-'))
    try {
      await writePrTourFiles(dir, {
        prompt: 'PROMPT',
        diffPatch: 'DIFF',
        contextMd: 'CTX',
        retryPrompt: 'RETRY'
      })
      expect(await readFile(join(dir, '.pr-tour/prompt.md'), 'utf8')).toBe('PROMPT')
      expect(await readFile(join(dir, '.pr-tour/diff.patch'), 'utf8')).toBe('DIFF')
      expect(await readFile(join(dir, '.pr-tour/context.md'), 'utf8')).toBe('CTX')
      expect(await readFile(join(dir, '.pr-tour/prompt.retry.md'), 'utf8')).toBe('RETRY')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
