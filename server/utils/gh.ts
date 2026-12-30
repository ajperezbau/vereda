import { CliError, isMissingBinary, runCli, type CliResult, type RunCliOptions } from './runCli'
import {
  ciCheckSchema,
  commitSchema,
  prDetailMetaSchema,
  prSummarySchema,
  reviewThreadSchema,
  type CiCheck,
  type CiCheckStatus,
  type Commit,
  type PrDetailMeta,
  type PrSummary,
  type ReviewThread
} from '../../shared/schema'

/**
 * Wrapper de `gh`: versión/auth para el preflight, lectura de PRs, hilos de
 * review y mapeo de errores accionables.
 */

export type GhErrorCode = 'not-installed' | 'not-authenticated' | 'rate-limit' | 'not-found' | 'network' | 'unknown'

export class GhError extends Error {
  readonly code: GhErrorCode
  readonly status?: number

  constructor(code: GhErrorCode, message: string, options: { status?: number, cause?: unknown } = {}) {
    super(message, { cause: options.cause })
    this.name = 'GhError'
    this.code = code
    this.status = options.status
  }
}

export function toGhError(error: unknown): GhError {
  if (error instanceof GhError) return error
  if (!(error instanceof CliError)) {
    return new GhError('unknown', error instanceof Error ? error.message : String(error), { cause: error })
  }

  if (isMissingBinary(error)) {
    return new GhError('not-installed', 'No se encontró `gh` en el PATH. Instálalo desde https://cli.github.com y vuelve a intentarlo.', { cause: error })
  }

  const text = `${error.stderr}\n${error.message}`.toLowerCase()

  if (text.includes('not logged into any github hosts') || text.includes('gh auth login') || text.includes('bad credentials')) {
    return new GhError('not-authenticated', 'gh no está autenticado. Ejecuta `gh auth login`.', { cause: error })
  }
  if (text.includes('rate limit') || text.includes('api rate limit exceeded')) {
    return new GhError('rate-limit', 'Se alcanzó el límite de peticiones de la API de GitHub. Espera unos minutos e inténtalo de nuevo.', { cause: error })
  }
  if (text.includes('could not resolve to a pullrequest') || text.includes('not found') || error.exitCode === 4) {
    return new GhError('not-found', 'No se encontró la PR indicada (revisa repositorio y número).', { cause: error })
  }
  if (error.timedOut || text.includes('timeout') || text.includes('tiempo de espera agotado') || text.includes('econnrefused') || text.includes('enotfound')) {
    return new GhError('network', 'No se pudo conectar con GitHub. Revisa tu conexión e inténtalo de nuevo.', { cause: error })
  }
  return new GhError('unknown', error.message, { cause: error })
}

export function gh(args: readonly string[], options: RunCliOptions = {}): Promise<CliResult> {
  return runCli('gh', args, { timeout: 30_000, ...options }).catch((error) => {
    throw toGhError(error)
  })
}

export async function ghVersion(): Promise<string> {
  const { stdout } = await gh(['--version'])
  // "gh version 2.100.0 (2026-09-03)"
  const match = /gh version (\S+)/.exec(stdout)
  return match?.[1] ?? stdout.split('\n')[0]?.trim() ?? ''
}

export interface GhAuthStatus {
  authenticated: boolean
  hosts: string[]
  raw: string
}

/**
 * `gh auth status` devuelve exit 1 cuando no hay ninguna sesión, y escribe el
 * detalle en stderr; en éxito puede escribir en ambos flujos.
 */
export async function ghAuthStatus(): Promise<GhAuthStatus> {
  try {
    const result = await runCli('gh', ['auth', 'status'], { timeout: 15_000 })
    return parseGhAuthStatus(`${result.stdout}\n${result.stderr}`, true)
  } catch (error) {
    if (error instanceof CliError) {
      if (error.exitCode === undefined) throw toGhError(error)
      return parseGhAuthStatus(`${error.stderr}\n${error.message}`, false)
    }
    throw toGhError(error)
  }
}

export function parseGhAuthStatus(output: string, exitOk: boolean): GhAuthStatus {
  const hosts = [...output.matchAll(/Logged in to (\S+)/g)].map(m => m[1]!.replace(/\.$/, ''))
  const authenticated = exitOk && hosts.length > 0
  return { authenticated, hosts, raw: output.trim() }
}

/* -------------------------------------------------------------------------- */
/*  Búsqueda de PRs pendientes                                                */
/* -------------------------------------------------------------------------- */

const SEARCH_JSON_FIELDS = 'number,title,repository,author,isDraft,updatedAt,url'

interface RawSearchPr {
  number?: number
  title?: string
  repository?: { nameWithOwner?: string, name?: string, owner?: { login?: string } }
  author?: { login?: string, name?: string, avatarUrl?: string } | null
  isDraft?: boolean
  updatedAt?: string
  url?: string
}

function repoFromSearchItem(item: RawSearchPr): string | null {
  if (item.repository?.nameWithOwner) return item.repository.nameWithOwner
  if (item.repository?.owner?.login && item.repository.name) {
    return `${item.repository.owner.login}/${item.repository.name}`
  }
  const match = /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/\d+/i.exec(item.url ?? '')
  return match ? `${match[1]}/${match[2]}` : null
}

export function mapSearchPr(item: RawSearchPr): PrSummary | null {
  const repo = repoFromSearchItem(item)
  if (!repo || !item.number || !item.title) return null
  const parsed = prSummarySchema.safeParse({
    number: item.number,
    title: item.title,
    repo,
    author: {
      login: item.author?.login ?? 'ghost',
      ...(item.author?.name ? { name: item.author.name } : {}),
      ...(item.author?.avatarUrl ? { avatarUrl: item.author.avatarUrl } : {})
    },
    headRefName: '',
    baseRefName: '',
    isDraft: item.isDraft ?? false,
    reviewRequested: true,
    updatedAt: item.updatedAt ?? new Date(0).toISOString()
  })
  return parsed.success ? parsed.data : null
}

export async function searchPendingPrs(limit = 50): Promise<PrSummary[]> {
  // `gh pr list` requiere un repo; `gh search prs` funciona en todos los repos del usuario.
  const { stdout } = await gh([
    'search', 'prs',
    '--review-requested=@me',
    '--state=open',
    `--limit=${limit}`,
    '--json', SEARCH_JSON_FIELDS
  ], { timeout: 30_000 })

  const items = parseJsonArray<RawSearchPr>(stdout, 'gh search prs')
  return items.map(mapSearchPr).filter((pr): pr is PrSummary => pr !== null)
}

/* -------------------------------------------------------------------------- */
/*  Detalle de PR                                                             */
/* -------------------------------------------------------------------------- */

const PR_VIEW_FIELDS = [
  'number',
  'title',
  'author',
  'headRefName',
  'baseRefName',
  'isDraft',
  'state',
  'additions',
  'deletions',
  'changedFiles',
  'updatedAt',
  'url',
  'baseRefOid',
  'headRefOid',
  'body',
  'reviewDecision',
  'statusCheckRollup',
  'commits'
].join(',')

interface RawPrView {
  number: number
  title: string
  author?: { login?: string, name?: string, avatarUrl?: string } | null
  headRefName: string
  baseRefName: string
  isDraft?: boolean
  state?: string
  additions?: number
  deletions?: number
  changedFiles?: number
  updatedAt: string
  url?: string
  baseRefOid?: string
  headRefOid?: string
  body?: string
  reviewDecision?: string
  statusCheckRollup?: unknown[]
  commits?: RawCommit[]
}

interface RawCommit {
  oid?: string
  messageHeadline?: string
  messageBody?: string
  authoredDate?: string
  authors?: Array<{ login?: string, name?: string }>
  author?: { name?: string }
}

export interface GhPrViewResult {
  pr: PrDetailMeta
  baseRefOid: string
  headRefOid: string
  commits: Commit[]
}

export function normalizeCommits(raw: RawCommit[] | undefined): Commit[] {
  return (raw ?? []).map((commit) => {
    const author = commit.authors?.[0]
    const message = [commit.messageHeadline ?? '', commit.messageBody ?? '']
      .filter(Boolean)
      .join('\n\n')
    return commitSchema.parse({
      oid: commit.oid ?? '',
      message: message || '(sin mensaje)',
      ...(commit.authoredDate ? { authoredAt: commit.authoredDate } : {}),
      ...(author?.login ? { authorLogin: author.login } : {}),
      ...(author?.name || commit.author?.name ? { authorName: author?.name ?? commit.author?.name } : {})
    })
  }).filter(commit => commit.oid !== '')
}

export function normalizeChecks(rollup: unknown[] | undefined): CiCheck[] {
  const checks: CiCheck[] = []
  for (const item of rollup ?? []) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>

    // StatusContext: { __typename: 'StatusContext', context, state, targetUrl, description }
    if (typeof entry.context === 'string') {
      const state = String(entry.state ?? '').toUpperCase()
      let status: CiCheckStatus = 'pending'
      if (state === 'SUCCESS') status = 'success'
      else if (state === 'FAILURE' || state === 'ERROR') status = 'failure'
      else if (state === 'PENDING' || state === 'EXPECTED') status = 'pending'
      const url = typeof entry.targetUrl === 'string' ? entry.targetUrl : undefined
      const description = typeof entry.description === 'string' ? entry.description : undefined
      checks.push(ciCheckSchema.parse({
        name: entry.context,
        status,
        ...(url ? { url } : {}),
        ...(description ? { description } : {})
      }))
      continue
    }

    // CheckRun: { __typename: 'CheckRun', name, workflowName, status, conclusion, detailsUrl }
    if (typeof entry.name === 'string') {
      const runStatus = String(entry.status ?? '').toUpperCase()
      const conclusion = String(entry.conclusion ?? '').toUpperCase()
      let status: CiCheckStatus = 'pending'
      if (runStatus && runStatus !== 'COMPLETED') {
        status = 'pending'
      } else if (conclusion === 'SUCCESS') status = 'success'
      else if (conclusion === 'NEUTRAL') status = 'neutral'
      else if (conclusion === 'SKIPPED') status = 'skipped'
      else if (conclusion === 'CANCELLED') status = 'cancelled'
      else if (conclusion === 'FAILURE' || conclusion === 'TIMED_OUT' || conclusion === 'ACTION_REQUIRED' || conclusion === 'STARTUP_FAILURE') status = 'failure'
      else if (conclusion === 'STALE') status = 'neutral'
      const url = typeof entry.detailsUrl === 'string' ? entry.detailsUrl : undefined
      const workflow = typeof entry.workflowName === 'string' ? entry.workflowName : undefined
      checks.push(ciCheckSchema.parse({
        name: entry.name,
        status,
        ...(url ? { url } : {}),
        ...(workflow ? { workflow } : {})
      }))
    }
  }
  return checks
}

export function mapPrView(raw: RawPrView, repo: string): GhPrViewResult {
  const author = raw.author
  const pr = prDetailMetaSchema.parse({
    number: raw.number,
    title: raw.title,
    repo,
    author: {
      login: author?.login ?? 'ghost',
      ...(author?.name ? { name: author.name } : {}),
      ...(author?.avatarUrl ? { avatarUrl: author.avatarUrl } : {})
    },
    headRefName: raw.headRefName,
    baseRefName: raw.baseRefName,
    isDraft: raw.isDraft ?? false,
    reviewRequested: false,
    additions: raw.additions ?? 0,
    deletions: raw.deletions ?? 0,
    changedFiles: raw.changedFiles ?? 0,
    updatedAt: raw.updatedAt,
    state: raw.state ?? 'OPEN',
    url: raw.url ?? '',
    body: raw.body ?? '',
    ...(raw.reviewDecision ? { reviewDecision: raw.reviewDecision } : {})
  })

  return {
    pr,
    baseRefOid: raw.baseRefOid ?? '',
    headRefOid: raw.headRefOid ?? '',
    commits: normalizeCommits(raw.commits)
  }
}

export async function viewPr(repo: string, number: number): Promise<GhPrViewResult & { checks: CiCheck[] }> {
  const { stdout } = await gh([
    'pr', 'view', String(number),
    '--repo', repo,
    '--json', PR_VIEW_FIELDS
  ], { timeout: 30_000 })

  const raw = parseJsonObject<RawPrView>(stdout, 'gh pr view')
  const mapped = mapPrView(raw, repo)
  return { ...mapped, checks: normalizeChecks(raw.statusCheckRollup) }
}

/* -------------------------------------------------------------------------- */
/*  Hilos de review (GraphQL)                                                 */
/* -------------------------------------------------------------------------- */

const REVIEW_THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100) {
        nodes {
          id
          isResolved
          isOutdated
          path
          line
          originalLine
          startLine
          diffSide
          comments(first: 50) {
            nodes {
              id
              databaseId
              author { login avatarUrl }
              body
              createdAt
              url
            }
          }
        }
      }
    }
  }
}`

interface RawThreadNode {
  id?: string
  isResolved?: boolean
  isOutdated?: boolean
  path?: string
  line?: number | null
  originalLine?: number | null
  startLine?: number | null
  diffSide?: string | null
  comments?: {
    nodes?: Array<{
      id?: string
      databaseId?: number
      author?: { login?: string, avatarUrl?: string } | null
      body?: string
      createdAt?: string
      url?: string
    }>
  }
}

export function mapReviewThreads(nodes: RawThreadNode[] | undefined): ReviewThread[] {
  const threads: ReviewThread[] = []
  for (const node of nodes ?? []) {
    if (!node?.id || !node.path) continue
    const comments = (node.comments?.nodes ?? []).filter(c => c?.id).map(comment => ({
      id: comment.id!,
      ...(typeof comment.databaseId === 'number' ? { databaseId: comment.databaseId } : {}),
      author: {
        login: comment.author?.login ?? 'ghost',
        ...(comment.author?.avatarUrl ? { avatarUrl: comment.author.avatarUrl } : {})
      },
      body: comment.body ?? '',
      createdAt: comment.createdAt ?? new Date(0).toISOString(),
      ...(comment.url ? { url: comment.url } : {})
    }))
    const parsed = reviewThreadSchema.safeParse({
      id: node.id,
      isResolved: node.isResolved ?? false,
      isOutdated: node.isOutdated ?? false,
      path: node.path,
      line: node.line ?? null,
      originalLine: node.originalLine ?? null,
      startLine: node.startLine ?? null,
      ...(node.diffSide === 'LEFT' || node.diffSide === 'RIGHT' ? { side: node.diffSide } : {}),
      comments
    })
    if (parsed.success) threads.push(parsed.data)
  }
  return threads
}

export async function fetchReviewThreads(repo: string, number: number): Promise<ReviewThread[]> {
  const [owner, name] = repo.split('/')
  if (!owner || !name) throw new GhError('not-found', `Repositorio inválido: ${repo}`)

  const { stdout } = await gh([
    'api', 'graphql',
    '-f', `query=${REVIEW_THREADS_QUERY}`,
    '-f', `owner=${owner}`,
    '-f', `name=${name}`,
    '-F', `number=${number}`
  ], { timeout: 30_000 })

  const payload = parseJsonObject<{
    data?: { repository?: { pullRequest?: { reviewThreads?: { nodes?: RawThreadNode[] } } } }
  }>(stdout, 'gh api graphql')

  return mapReviewThreads(payload.data?.repository?.pullRequest?.reviewThreads?.nodes)
}

/* -------------------------------------------------------------------------- */
/*  Helpers JSON                                                              */
/* -------------------------------------------------------------------------- */

function parseJsonObject<T>(stdout: string, source: string): T {
  try {
    return JSON.parse(stdout) as T
  } catch {
    throw new GhError('unknown', `${source} devolvió JSON inválido.`)
  }
}

function parseJsonArray<T>(stdout: string, source: string): T[] {
  try {
    const parsed = JSON.parse(stdout) as unknown
    return Array.isArray(parsed) ? parsed as T[] : []
  } catch {
    throw new GhError('unknown', `${source} devolvió JSON inválido.`)
  }
}
