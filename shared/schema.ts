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
