import { prSummarySchema, type PrSummary } from '#shared/schema'

/**
 * Datos de muestra SOLO para diseño y pruebas E2E: se cargan con `?fixtures`.
 * La lista real de PRs llega de `GET /api/prs` en la fase 1.
 */
export const PR_FIXTURES: PrSummary[] = [
  {
    number: 128,
    title: 'Cachear diffs por headSha y limpiar worktrees huérfanos',
    repo: 'acme/vereda-demo',
    author: { login: 'lucia-m', name: 'Lucía M.' },
    headRefName: 'feat/diff-cache',
    baseRefName: 'main',
    isDraft: false,
    reviewRequested: true,
    additions: 412,
    deletions: 87,
    changedFiles: 9,
    updatedAt: '2026-12-29T18:42:00Z'
  },
  {
    number: 131,
    title: 'Parsear archivos renombrados y binarios en el diff unificado',
    repo: 'acme/vereda-demo',
    author: { login: 'tomas-dev', name: 'Tomás D.' },
    headRefName: 'fix/rename-parse',
    baseRefName: 'main',
    isDraft: true,
    reviewRequested: true,
    additions: 156,
    deletions: 24,
    changedFiles: 4,
    updatedAt: '2026-12-30T09:15:00Z'
  }
].map(pr => prSummarySchema.parse(pr))
