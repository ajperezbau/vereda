import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Commit, Diff, DiffFileStatus, PrDetailMeta, ReviewThread } from '../../shared/schema'
import { isTestFile } from '../../shared/test-heuristics'

/**
 * Construcción del prompt para la guía (inspirado en el enfoque de revisión de
 * T3 Code, MIT: explicar el "porqué", recorrer los cambios en orden, señalar
 * riesgos y dejar preguntas concretas al revisor).
 */

export interface GuidePromptInput {
  pr: PrDetailMeta
  headSha: string
  diff: Diff
  rawDiff: string
  commits: Commit[]
  threads: ReviewThread[]
}

const MAX_INLINE_PROMPT_CHARS = 60_000

const STATUS_LABEL: Record<DiffFileStatus, string> = {
  added: 'añadido',
  deleted: 'eliminado',
  renamed: 'renombrado',
  copied: 'copiado',
  modified: 'modificado'
}

function rangeOf(numbers: Array<number | undefined>): string {
  const defined = numbers.filter((n): n is number => typeof n === 'number')
  if (!defined.length) return '∅'
  return `${Math.min(...defined)}–${Math.max(...defined)}`
}

export function summarizeFileRanges(diff: Diff): string {
  return diff.files.map((file) => {
    const testMark = isTestFile(file.path) ? ' [test]' : ''
    const head = `- ${file.path}${testMark} (${STATUS_LABEL[file.status]}${file.binary ? ', binario' : ''}, +${file.additions} −${file.deletions})`
    if (file.binary) return `${head}: sin diff de texto (no sirve para extractos)`
    if (!file.hunks.length) return `${head}: sin cambios de contenido`
    const hunks = file.hunks.map((hunk, index) => {
      const oldRange = rangeOf(hunk.lines.map(l => l.oldLine))
      const newRange = rangeOf(hunk.lines.map(l => l.newLine))
      return `hunk ${index + 1}: old ${oldRange}, new ${newRange}`
    })
    return `${head}: ${hunks.join('; ')}`
  }).join('\n')
}

export function buildContextMd(input: GuidePromptInput): string {
  const { pr, headSha, diff, commits, threads } = input
  const lines: string[] = []
  lines.push(`# Contexto de la PR ${pr.repo}#${pr.number}`, '')
  lines.push(`- Repo: ${pr.repo}`)
  lines.push(`- PR: #${pr.number} — ${pr.title}`)
  lines.push(`- Autor: ${pr.author.name ?? pr.author.login} (@${pr.author.login})`)
  lines.push(`- Ramas: \`${pr.headRefName}\` → \`${pr.baseRefName}\``)
  lines.push(`- Head SHA: \`${headSha}\``)
  lines.push(`- Estado: ${pr.state}`)
  lines.push(`- Cambios: +${pr.additions} −${pr.deletions} en ${pr.changedFiles} archivos`)
  lines.push('', '## Descripción', '', pr.body?.trim() || '(sin descripción)', '')
  lines.push('## Commits', '')
  if (commits.length === 0) {
    lines.push('- (sin commits)')
  } else {
    for (const commit of commits) {
      lines.push(`- \`${commit.oid.slice(0, 7)}\` ${commit.message.split('\n')[0]}${commit.authorName || commit.authorLogin ? ` — ${commit.authorName ?? commit.authorLogin}` : ''}`)
    }
  }
  lines.push('', '## Archivos cambiados', '')
  lines.push('| Archivo | Estado | + | − |', '|---|---|---|---|')
  for (const file of diff.files) {
    lines.push(`| \`${file.path}\` | ${STATUS_LABEL[file.status]}${file.binary ? ' (binario)' : ''} | ${file.additions} | ${file.deletions} |`)
  }
  const testFiles = diff.files.filter(file => isTestFile(file.path)).map(file => file.path)
  lines.push('', '## Archivos de test cambiados', '')
  if (testFiles.length === 0) {
    lines.push('- (ninguno)')
  } else {
    for (const path of testFiles) lines.push(`- \`${path}\``)
  }
  lines.push('', '## Hilos de review existentes', '')
  if (threads.length === 0) {
    lines.push('- (sin hilos)')
  } else {
    for (const thread of threads) {
      const flags = [thread.isResolved ? 'resuelto' : 'abierto', thread.isOutdated ? 'obsoleto' : null].filter(Boolean).join(', ')
      for (const comment of thread.comments) {
        const body = comment.body.replace(/\s+/g, ' ').slice(0, 300)
        lines.push(`- \`${thread.path}${thread.line ? `:${thread.line}` : ''}\` @${comment.author.login} (${flags}): ${body}`)
      }
    }
  }
  return `${lines.join('\n')}\n`
}

export function buildGuidePrompt(input: GuidePromptInput): string {
  const { pr, headSha, diff } = input
  return `Eres un revisor de código senior preparando una guía de revisión (un "tour") para una Pull Request de GitHub.

## Objetivo
Ordenar la revisión de la PR en paradas breves y autocontenidas. Cada parada debe explicar qué cambia y por qué importa, mostrar los extractos clave del diff, señalar riesgos y dejar preguntas concretas al revisor humano. La guía se muestra junto al diff de la PR, así que el revisor ya verá el código: tu valor está en la narrativa, el orden y lo que hay que mirar con atención.

## Material disponible
Trabajas dentro de un worktree temporal en el commit head de la PR (solo lectura).
- \`.pr-tour/diff.patch\`: diff unificado completo contra el merge-base.
- \`.pr-tour/context.md\`: metadatos, commits, archivos e hilos de review existentes.
- El código completo de la PR está en el worktree; puedes leer cualquier archivo con tus herramientas de solo lectura (\`read\`, \`glob\`, \`grep\`).

## Reglas
- Solo lectura: no intentes modificar archivos ni ejecutar comandos; no tienes permitido hacerlo.
- No inventes rutas, líneas ni contenido. Cita solo archivos que aparezcan en el diff y números de línea reales del diff.
- Cada extracto (\`excerpts[]\`) debe estar dentro de un único hunk, con un rango de 3 a 25 líneas, usando números de línea del lado indicado:
  - \`side: "new"\`: líneas del lado nuevo (contexto y añadidas), por defecto.
  - \`side: "old"\`: líneas del lado viejo (contexto y eliminadas); úsalo para archivos eliminados o bloques que solo existen en el lado viejo.
  - Los archivos binarios no admiten extractos.
- Todos los archivos cambiados de la PR deben quedar cubiertos al menos una vez: o en \`excerpts[]\` o en \`files[]\` de alguna parada.
- \`files[]\` de una parada = otros archivos de la PR relacionados con esa parada que no muestras como extracto ("también en esta parada").
- \`notes[]\`: notas breves del revisor, ancladas opcionalmente a \`path\` + \`side\` + \`line\` (la línea debe existir en un hunk de ese lado).
- \`questions[]\`: preguntas concretas que el revisor debería hacerse o hacer al autor.
- \`tests[]\` (opcional por parada): hunks de archivos de test **cambiados en esta PR** que ejercitan el código mostrado, con un caption de qué demuestran. Cada entrada lleva \`path\`, \`side\`, \`start\`, \`end\`, \`caption\` y \`forExcerpt\` (índice 0-based del extracto de la parada al que cubre; omítelo si aplica a toda la parada). Mismos límites que los extractos: dentro de un hunk, 3–25 líneas. No inventes tests ni incluyas archivos que no estén en el diff; si no hay tests, usa \`[]\`.
- \`attention\`: solo si hay algo arriesgado, difícil de verificar o que requiere atención especial; texto corto; omítelo si no aplica.
- No incluyas \`flow\`, \`version\`, \`headSha\` ni \`generatedAt\`: los añade la herramienta.
- Escribe en español, con títulos y resúmenes concisos.
- Entre 2 y 8 paradas (para PRs pequeñas, 1–3), ordenadas de lo más importante al comienzo: cambio central → cambios de apoyo → tests/config → limpieza.

## Formato de salida
Responde ÚNICAMENTE con un objeto JSON válido, sin bloques de código markdown ni texto antes o después, con esta forma:
{
  "title": "título corto de la guía",
  "summary": "resumen de 1–3 frases de la PR",
  "stops": [
    {
      "id": "slug-corto-unico",
      "title": "título de la parada",
      "summary": "qué cambia y por qué importa (1–3 frases)",
      "attention": "opcional",
      "excerpts": [
        { "path": "ruta/exacta/en/el/diff.ts", "side": "new", "start": 12, "end": 24, "caption": "qué mirar en este extracto" }
      ],
      "files": ["otra/ruta/de/la/pr.ts"],
      "notes": [
        { "body": "observación o matiz", "path": "ruta/exacta.ts", "side": "new", "line": 15 }
      ],
      "questions": [
        "pregunta concreta para la review"
      ],
      "tests": [
        { "path": "tests/foo.test.ts", "side": "new", "start": 1, "end": 10, "caption": "qué demuestra este test", "forExcerpt": 0 }
      ]
    }
  ]
}

## PR
- Repo: ${pr.repo}
- Número: #${pr.number}
- Título: ${pr.title}
- Autor: ${pr.author.name ?? pr.author.login} (@${pr.author.login})
- Ramas: ${pr.headRefName} → ${pr.baseRefName}
- Head SHA: ${headSha}
- Cambios: +${pr.additions} −${pr.deletions} en ${pr.changedFiles} archivos

## Archivos cambiados y rangos de línea válidos por hunk
${summarizeFileRanges(diff)}

## Archivos de test cambiados en la PR
${diff.files.filter(file => isTestFile(file.path)).map(file => `- ${file.path} (${STATUS_LABEL[file.status]}, +${file.additions} −${file.deletions})`).join('\n') || '(ninguno: usa "tests": [] en todas las paradas)'}

Recuerda: responde solo con el JSON válido de la guía.`
}

export function buildRepairPrompt(originalPrompt: string, errorMessage: string, previousOutput: string): string {
  const clipped = previousOutput.length > 4000
    ? `${previousOutput.slice(0, 4000)}\n…(recortado)`
    : previousOutput
  return `Tu respuesta anterior no pasó la validación de Vereda.

Motivo: ${errorMessage}

Corrige el problema y responde de nuevo ÚNICAMENTE con el objeto JSON completo y válido de la guía (sin markdown ni texto adicional). Presta especial atención a que las rutas existan en el diff (también en \`tests[]\`, que solo puede citar tests cambiados en la PR) y a que los rangos \`start\`–\`end\` estén dentro de un hunk del lado indicado.

Última salida recibida (recortada):
<<<
${clipped}
>>>

Instrucciones originales:
${originalPrompt}`
}

/** Mensaje que se pasa a `opencode run`: el prompt directo salvo que sea enorme. */
export function buildHarnessMessage(prompt: string): string {
  if (prompt.length <= MAX_INLINE_PROMPT_CHARS) return prompt
  return 'Lee .pr-tour/prompt.md y .pr-tour/context.md en este directorio y sigue esas instrucciones al pie de la letra. Responde solo con el JSON de la guía.'
}

export interface PrTourFiles {
  prompt: string
  diffPatch: string
  contextMd: string
  retryPrompt?: string
}

export async function writePrTourFiles(cwd: string, files: PrTourFiles): Promise<void> {
  const dir = join(cwd, '.pr-tour')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'prompt.md'), files.prompt, 'utf8')
  await writeFile(join(dir, 'diff.patch'), files.diffPatch, 'utf8')
  await writeFile(join(dir, 'context.md'), files.contextMd, 'utf8')
  if (files.retryPrompt) {
    await writeFile(join(dir, 'prompt.retry.md'), files.retryPrompt, 'utf8')
  }
}
