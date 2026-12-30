import { createError, getQuery, getRouterParam } from 'h3'
import { prDetailSchema, prRefSchema } from '../../../../shared/schema'
import { parseUnifiedDiff } from '../../../../shared/diff'
import { fetchReviewThreads, viewPr } from '../../../utils/gh'
import { getPrDiff } from '../../../utils/git'
import { toHttpError } from '../../../utils/http'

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
      message: 'Usa /api/pr/<número>?repo=owner/name'
    })
  }

  const { repo, number } = parsedKey.data

  try {
    const detail = await viewPr(repo, number)
    const [diffResult, threads] = await Promise.all([
      getPrDiff(repo, number, detail.pr.baseRefName, detail.headRefOid || undefined),
      fetchReviewThreads(repo, number)
    ])

    return prDetailSchema.parse({
      pr: detail.pr,
      headSha: diffResult.headSha,
      baseSha: diffResult.baseSha,
      diff: parseUnifiedDiff(diffResult.raw),
      threads,
      checks: detail.checks,
      commits: detail.commits
    })
  } catch (error) {
    throw toHttpError(error)
  }
})
