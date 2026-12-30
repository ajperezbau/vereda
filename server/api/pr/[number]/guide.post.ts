import { createError, createEventStream, getQuery, getRouterParam, readBody } from 'h3'
import { prRefSchema, type GuideStreamEvent } from '../../../../shared/schema'
import { parseUnifiedDiff } from '../../../../shared/diff'
import { fetchReviewThreads, viewPr } from '../../../utils/gh'
import { createWorktree, getPrDiff, removeWorktree } from '../../../utils/git'
import { generateGuide } from '../../../utils/guide'
import { getHarness } from '../../../utils/opencode'
import { toHttpError } from '../../../utils/http'

const HARNESS_TIMEOUT_MS = 15 * 60 * 1000

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const rawNumber = getRouterParam(event, 'number')
  const parsedKey = prRefSchema.safeParse({
    repo: typeof query.repo === 'string' ? query.repo : '',
    number: Number(rawNumber)
  })
  if (!parsedKey.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Parámetros de PR inválidos',
      message: 'Usa POST /api/pr/<número>/guide?repo=owner/name'
    })
  }
  const { repo, number } = parsedKey.data

  const body = await readBody<{ model?: unknown }>(event).catch(() => null)
  const model = typeof body?.model === 'string' && body.model.trim()
    ? body.model.trim()
    : (process.env.VEREDA_MODEL?.trim() || undefined)
  const agent = process.env.VEREDA_AGENT?.trim() || 'opencode'

  const stream = createEventStream(event)
  const abortController = new AbortController()
  stream.onClosed(() => abortController.abort())

  function send(payload: GuideStreamEvent) {
    stream.push({ data: JSON.stringify(payload) }).catch(() => {})
  }

  void (async () => {
    let repoDir: string | null = null
    let worktree: string | null = null

    try {
      send({ type: 'phase', phase: 'preparing', message: 'Obteniendo metadatos y diff de la PR…' })
      const detail = await viewPr(repo, number)
      const [diffResult, threads] = await Promise.all([
        getPrDiff(repo, number, detail.pr.baseRefName, detail.headRefOid || undefined),
        fetchReviewThreads(repo, number)
      ])
      repoDir = diffResult.repoDir
      const diff = parseUnifiedDiff(diffResult.raw)

      send({ type: 'phase', phase: 'preparing', message: 'Preparando worktree temporal…' })
      worktree = await createWorktree(repoDir, diffResult.headSha, `${repo.replace('/', '-')}-pr-${number}`)

      send({ type: 'phase', phase: 'running', message: 'Generando guía con OpenCode en modo solo lectura…' })
      const harness = getHarness(agent)
      let lastProgress = ''
      const pushProgress = (message: string) => {
        if (!message || message === lastProgress) return
        lastProgress = message
        send({ type: 'progress', message })
      }

      const result = await generateGuide({
        worktree,
        promptInput: {
          pr: detail.pr,
          headSha: diffResult.headSha,
          diff,
          rawDiff: diffResult.raw,
          commits: detail.commits,
          threads
        },
        harness,
        ...(model ? { model } : {}),
        timeoutMs: HARNESS_TIMEOUT_MS,
        signal: abortController.signal,
        onProgress: pushProgress
      })

      send({ type: 'guide', guide: result.guide })
      send({ type: 'phase', phase: 'done', message: 'Guía lista.' })
    } catch (error) {
      const httpError = toHttpError(error)
      const code = (httpError.data as { code?: string } | undefined)?.code
      send({
        type: 'error',
        message: httpError.message || 'No se pudo generar la guía.',
        ...(code ? { code } : {})
      })
    } finally {
      if (worktree && repoDir) {
        await removeWorktree(repoDir, worktree).catch(() => {})
      }
      await stream.close().catch(() => {})
    }
  })()

  return stream.send()
})
