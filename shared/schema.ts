import { z } from 'zod'

/**
 * Contratos compartidos entre la SPA y el servidor.
 * Todo lo que cruza la API o se persiste en IndexedDB pasa por estos schemas.
 */

export const APP_NAME = 'Vereda'
export const DEFAULT_PORT = 4317
export const SUPPORTED_OPENCODE_MAJOR = 2
export const MIN_NODE_VERSION = '22.13.0'

/* -------------------------------------------------------------------------- */
/*  GitHub / PRs                                                              */
/* -------------------------------------------------------------------------- */

export const repoSlugSchema = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/, 'Formato esperado: owner/repo')

export const prRefSchema = z.object({
  repo: repoSlugSchema,
  number: z.number().int().positive()
})
export type PrRef = z.infer<typeof prRefSchema>

export const prAuthorSchema = z.object({
  login: z.string().min(1),
  name: z.string().optional(),
  avatarUrl: z.string().url().optional()
})

export const prSummarySchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  repo: repoSlugSchema,
  author: prAuthorSchema,
  headRefName: z.string(),
  baseRefName: z.string(),
  isDraft: z.boolean().default(false),
  reviewRequested: z.boolean().default(false),
  additions: z.number().int().nonnegative().default(0),
  deletions: z.number().int().nonnegative().default(0),
  changedFiles: z.number().int().nonnegative().default(0),
  updatedAt: z.string()
})
export type PrSummary = z.infer<typeof prSummarySchema>

export function prKeyToString(key: Pick<PrRef, 'repo' | 'number'>): string {
  return `${key.repo}#${key.number}`
}

/* -------------------------------------------------------------------------- */
/*  Preflight                                                                 */
/* -------------------------------------------------------------------------- */

export const checkStatusSchema = z.enum(['ok', 'warn', 'error'])
export type CheckStatus = z.infer<typeof checkStatusSchema>

export const preflightCheckSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: checkStatusSchema,
  detail: z.string().optional(),
  version: z.string().optional(),
  help: z.string().optional()
})
export type PreflightCheck = z.infer<typeof preflightCheckSchema>

export const preflightSchema = z.object({
  ok: z.boolean(),
  checks: z.array(preflightCheckSchema),
  collectedAt: z.string()
})
export type PreflightResult = z.infer<typeof preflightSchema>

/* -------------------------------------------------------------------------- */
/*  Guía                                                                      */
/* -------------------------------------------------------------------------- */

export const diffSideSchema = z.enum(['old', 'new'])
export type DiffSide = z.infer<typeof diffSideSchema>

/** Extracto de código dentro de un hunk (líneas 1-based, inclusivas). */
export const excerptSchema = z.object({
  path: z.string().min(1),
  side: diffSideSchema.default('new'),
  start: z.number().int().positive(),
  end: z.number().int().positive(),
  caption: z.string().min(1).optional(),
  note: z.string().min(1).optional()
})
export type Excerpt = z.infer<typeof excerptSchema>

/** Test cambiado en la PR asociado a una parada (fase 2b). */
export const testRefSchema = excerptSchema.extend({
  forExcerpt: z.number().int().nonnegative().optional(),
  source: z.enum(['agent', 'import', 'naming', 'same-package']).optional()
})
export type TestRef = z.infer<typeof testRefSchema>

/** Nota anclada opcionalmente a un archivo/línea del diff. */
export const noteSchema = z.object({
  body: z.string().min(1),
  path: z.string().min(1).optional(),
  side: diffSideSchema.optional(),
  line: z.number().int().positive().optional()
})
export type Note = z.infer<typeof noteSchema>

export const stopSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().default(''),
  attention: z.string().min(1).optional(),
  excerpts: z.array(excerptSchema).default([]),
  files: z.array(z.string().min(1)).default([]),
  notes: z.array(noteSchema).default([]),
  questions: z.array(z.string().min(1)).default([]),
  tests: z.array(testRefSchema).default([])
})
export type Stop = z.infer<typeof stopSchema>

export const flowNodeKindSchema = z.enum([
  'ui',
  'service',
  'data',
  'test',
  'config',
  'external'
])
export type FlowNodeKind = z.infer<typeof flowNodeKindSchema>

export const flowNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: flowNodeKindSchema.default('service'),
  summary: z.string().optional(),
  paths: z.array(z.string().min(1)).default([]),
  stop: z.number().int().nonnegative().optional()
})
export type FlowNode = z.infer<typeof flowNodeSchema>

export const flowEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional()
})
export type FlowEdge = z.infer<typeof flowEdgeSchema>

export const flowSchema = z.object({
  nodes: z.array(flowNodeSchema).min(1),
  edges: z.array(flowEdgeSchema).default([])
})
export type Flow = z.infer<typeof flowSchema>

export const guideSchema = z.object({
  version: z.literal(1).default(1),
  headSha: z.string().min(7),
  model: z.string().min(1).optional(),
  generatedAt: z.string().min(1),
  title: z.string().min(1).optional(),
  summary: z.string().optional(),
  stops: z.array(stopSchema).min(1),
  flow: flowSchema.optional()
})
export type Guide = z.infer<typeof guideSchema>

/* -------------------------------------------------------------------------- */
/*  Diff                                                                      */
/* -------------------------------------------------------------------------- */

export const diffLineTypeSchema = z.enum(['context', 'add', 'del'])
export type DiffLineType = z.infer<typeof diffLineTypeSchema>

export const diffLineSchema = z.object({
  type: diffLineTypeSchema,
  content: z.string(),
  oldLine: z.number().int().positive().optional(),
  newLine: z.number().int().positive().optional()
})
export type DiffLine = z.infer<typeof diffLineSchema>

export const diffHunkSchema = z.object({
  header: z.string(),
  oldStart: z.number().int().nonnegative(),
  oldLines: z.number().int().nonnegative(),
  newStart: z.number().int().nonnegative(),
  newLines: z.number().int().nonnegative(),
  section: z.string().optional(),
  lines: z.array(diffLineSchema)
})
export type DiffHunk = z.infer<typeof diffHunkSchema>

export const diffFileStatusSchema = z.enum(['added', 'deleted', 'modified', 'renamed', 'copied'])
export type DiffFileStatus = z.infer<typeof diffFileStatusSchema>

export const diffFileSchema = z.object({
  path: z.string().min(1),
  oldPath: z.string().nullable(),
  newPath: z.string().nullable(),
  status: diffFileStatusSchema,
  binary: z.boolean().default(false),
  oldMode: z.string().optional(),
  newMode: z.string().optional(),
  language: z.string().optional(),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  hunks: z.array(diffHunkSchema)
})
export type DiffFile = z.infer<typeof diffFileSchema>

export const diffSchema = z.object({
  files: z.array(diffFileSchema),
  additions: z.number().int().nonnegative(),
  deletions: z.number().int().nonnegative(),
  changedFiles: z.number().int().nonnegative()
})
export type Diff = z.infer<typeof diffSchema>

/* -------------------------------------------------------------------------- */
/*  PR: hilos, checks, commits y detalle                                      */
/* -------------------------------------------------------------------------- */

export const reviewCommentSchema = z.object({
  id: z.string(),
  databaseId: z.number().int().optional(),
  author: z.object({
    login: z.string(),
    avatarUrl: z.string().url().optional()
  }),
  body: z.string(),
  createdAt: z.string(),
  url: z.string().optional()
})
export type ReviewComment = z.infer<typeof reviewCommentSchema>

export const reviewThreadSchema = z.object({
  id: z.string(),
  isResolved: z.boolean(),
  isOutdated: z.boolean(),
  path: z.string().min(1),
  line: z.number().int().positive().nullable().optional(),
  originalLine: z.number().int().positive().nullable().optional(),
  startLine: z.number().int().positive().nullable().optional(),
  side: z.enum(['LEFT', 'RIGHT']).optional(),
  comments: z.array(reviewCommentSchema)
})
export type ReviewThread = z.infer<typeof reviewThreadSchema>

export const ciCheckStatusSchema = z.enum(['success', 'failure', 'pending', 'neutral', 'skipped', 'cancelled'])
export type CiCheckStatus = z.infer<typeof ciCheckStatusSchema>

export const ciCheckSchema = z.object({
  name: z.string(),
  status: ciCheckStatusSchema,
  description: z.string().optional(),
  url: z.string().optional(),
  workflow: z.string().optional()
})
export type CiCheck = z.infer<typeof ciCheckSchema>

export const commitSchema = z.object({
  oid: z.string(),
  message: z.string(),
  authoredAt: z.string().optional(),
  authorLogin: z.string().optional(),
  authorName: z.string().optional()
})
export type Commit = z.infer<typeof commitSchema>

export const prDetailMetaSchema = prSummarySchema.extend({
  state: z.string().default('OPEN'),
  url: z.string().default(''),
  body: z.string().default(''),
  reviewDecision: z.string().optional()
})
export type PrDetailMeta = z.infer<typeof prDetailMetaSchema>

export const prDetailSchema = z.object({
  pr: prDetailMetaSchema,
  headSha: z.string().min(7),
  baseSha: z.string().min(7),
  diff: diffSchema,
  threads: z.array(reviewThreadSchema),
  checks: z.array(ciCheckSchema),
  commits: z.array(commitSchema)
})
export type PrDetail = z.infer<typeof prDetailSchema>

export const prListResultSchema = z.object({
  prs: z.array(prSummarySchema)
})
export type PrListResult = z.infer<typeof prListResultSchema>

/* -------------------------------------------------------------------------- */
/*  Guía: eventos SSE y progreso del tour                                     */
/* -------------------------------------------------------------------------- */

export const guidePhaseSchema = z.enum(['preparing', 'running', 'validating', 'done'])
export type GuidePhase = z.infer<typeof guidePhaseSchema>

export const guideStreamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('phase'), phase: guidePhaseSchema, message: z.string() }),
  z.object({
    type: z.literal('progress'),
    message: z.string(),
    tool: z.string().optional(),
    status: z.string().optional()
  }),
  z.object({ type: z.literal('guide'), guide: guideSchema }),
  z.object({ type: z.literal('error'), message: z.string(), code: z.string().optional() })
])
export type GuideStreamEvent = z.infer<typeof guideStreamEventSchema>

export const guideProgressSchema = z.object({
  key: z.string(),
  repo: repoSlugSchema,
  number: z.number().int().positive(),
  headSha: z.string().min(7),
  stopIndex: z.number().int().nonnegative(),
  seen: z.array(z.string()),
  updatedAt: z.string()
})
export type GuideProgress = z.infer<typeof guideProgressSchema>

export const storedGuideSchema = z.object({
  key: z.string(),
  guide: guideSchema,
  savedAt: z.string()
})
export type StoredGuide = z.infer<typeof storedGuideSchema>
