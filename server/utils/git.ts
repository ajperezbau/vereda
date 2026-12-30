import { existsSync } from 'node:fs'
import { mkdir, readdir, realpath, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { runCli, type CliResult, type RunCliOptions } from './runCli'
import { toGhError } from './gh'

/**
 * Capa de git: clon bare en caché, fetch de `refs/pull/N/head`, diff contra el
 * merge-base y worktrees temporales para el agente (fase 2).
 * Nunca toca el worktree del usuario.
 */

export function cacheRoot(): string {
  const custom = process.env.VEREDA_CACHE_DIR?.trim()
  return custom || join(homedir(), '.cache', 'vereda')
}

export function reposDir(): string {
  return join(cacheRoot(), 'repos')
}

export function repoCacheDir(repo: string): string {
  return join(reposDir(), `${repo.replace('/', '__')}.git`)
}

export function worktreesRoot(): string {
  return join(cacheRoot(), 'worktrees')
}

export function git(args: readonly string[], options: RunCliOptions = {}): Promise<CliResult> {
  return runCli('git', args, { timeout: 120_000, ...options })
}

export async function gitVersion(): Promise<string> {
  const { stdout } = await git(['--version'])
  const match = /git version (\S+)/.exec(stdout)
  return match?.[1] ?? stdout.trim()
}

async function revParse(cwd: string, ref: string): Promise<string> {
  const { stdout } = await git(['rev-parse', ref], { cwd })
  return stdout.trim()
}

/**
 * Clona en bare con `--filter=blob:none` (los blobs se piden bajo demanda) usando
 * `gh repo clone` para reutilizar la autenticación del usuario. Si `remoteUrl`
 * se pasa, clona directamente de esa URL (útil en tests con repos locales).
 */
export async function ensureBareRepo(repo: string, remoteUrl?: string): Promise<string> {
  const dir = repoCacheDir(repo)
  if (existsSync(join(dir, 'HEAD'))) return dir

  await mkdir(dirname(dir), { recursive: true })
  try {
    if (remoteUrl) {
      await git(['clone', '--bare', '--no-tags', remoteUrl, dir], { timeout: 240_000 })
    } else {
      await runCli('gh', [
        'repo', 'clone', repo, dir, '--no-upstream',
        '--', '--bare', '--filter=blob:none', '--no-tags'
      ], { timeout: 240_000 })
    }
  } catch (error) {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
    throw toGhError(error)
  }
  return dir
}

export interface PrDiffResult {
  repoDir: string
  headSha: string
  baseSha: string
  raw: string
}

/**
 * Actualiza la rama base, trae `refs/pull/N/head` (con fallback al sha del head),
 * calcula el merge-base y devuelve el diff unificado `merge-base...head`.
 */
export async function getPrDiff(
  repo: string,
  number: number,
  baseRefName: string,
  headShaHint?: string
): Promise<PrDiffResult> {
  const repoDir = await ensureBareRepo(repo)
  const baseRef = `refs/remotes/origin/${baseRefName}`
  const prRef = `refs/remotes/pull/${number}/head`

  await git(['fetch', '--no-tags', 'origin', `+refs/heads/${baseRefName}:${baseRef}`], {
    cwd: repoDir,
    timeout: 180_000
  })

  let headSha: string
  try {
    await git(['fetch', '--no-tags', 'origin', `+refs/pull/${number}/head:${prRef}`], {
      cwd: repoDir,
      timeout: 180_000
    })
    headSha = await revParse(repoDir, prRef)
  } catch (error) {
    if (!headShaHint) {
      throw error
    }
    await git(['fetch', '--no-tags', 'origin', headShaHint], { cwd: repoDir, timeout: 180_000 })
    headSha = await revParse(repoDir, headShaHint)
  }

  let baseSha: string
  try {
    baseSha = (await git(['merge-base', baseRef, headSha], { cwd: repoDir })).stdout.trim()
  } catch {
    baseSha = await revParse(repoDir, baseRef)
  }
  if (!baseSha) {
    throw new Error('No se pudo calcular el merge-base de la PR')
  }

  const { stdout: raw } = await git([
    'diff',
    '--no-ext-diff',
    '--no-color',
    '--unified=3',
    '--find-renames',
    '--find-copies',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    baseSha,
    headSha
  ], { cwd: repoDir, timeout: 180_000, maxBuffer: 128 * 1024 * 1024 })

  return { repoDir, headSha, baseSha, raw }
}

/* -------------------------------------------------------------------------- */
/*  Worktrees temporales                                                      */
/* -------------------------------------------------------------------------- */

export async function createWorktree(repoDir: string, ref: string, label: string): Promise<string> {
  await mkdir(worktreesRoot(), { recursive: true })
  const safe = label.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'pr'
  const worktreePath = join(worktreesRoot(), `${safe}-${randomUUID().slice(0, 8)}`)
  await git(['worktree', 'add', '--detach', worktreePath, ref], { cwd: repoDir, timeout: 120_000 })
  return worktreePath
}

export async function removeWorktree(repoDir: string, worktreePath: string): Promise<void> {
  await git(['worktree', 'remove', '--force', worktreePath], { cwd: repoDir }).catch(() => {})
  await rm(worktreePath, { recursive: true, force: true }).catch(() => {})
  await git(['worktree', 'prune'], { cwd: repoDir }).catch(() => {})
}

/**
 * Barrido de arranque: elimina worktrees temporales registrados bajo
 * `cache/worktrees` y restos en disco. No toca worktrees ajenos a la caché.
 */
export async function sweepOrphanWorktrees(): Promise<string[]> {
  const removed: string[] = []
  const workRoot = worktreesRoot()
  const canonical = (path: string) => realpath(path).catch(() => path)
  const canonicalWorkRoot = await canonical(workRoot)

  const isInsideWorkRoot = async (candidate: string, canonicalWorkRootPath: string): Promise<boolean> => {
    const resolved = await canonical(candidate)
    const rel = relative(canonicalWorkRootPath, resolved)
    return Boolean(rel) && !rel.startsWith('..') && !rel.startsWith(sep)
  }

  const repoDirs: string[] = []
  if (existsSync(reposDir())) {
    for (const entry of await readdir(reposDir())) {
      const dir = join(reposDir(), entry)
      if (existsSync(join(dir, 'HEAD'))) repoDirs.push(dir)
    }
  }

  for (const dir of repoDirs) {
    try {
      const canonicalDir = await canonical(dir)
      const { stdout } = await git(['worktree', 'list', '--porcelain'], { cwd: dir })
      const paths = stdout
        .split('\n')
        .filter(line => line.startsWith('worktree '))
        .map(line => line.slice('worktree '.length).trim())
        .filter(Boolean)

      for (const worktreePath of paths) {
        if ((await canonical(worktreePath)) === canonicalDir) continue
        if (!(await isInsideWorkRoot(worktreePath, canonicalWorkRoot))) continue
        await rm(worktreePath, { recursive: true, force: true }).catch(() => {})
        if (!removed.includes(worktreePath)) removed.push(worktreePath)
      }
    } catch {
      // repo corrupto o a medio clonar: se ignora en el barrido
    }
  }

  if (existsSync(workRoot)) {
    for (const entry of await readdir(workRoot)) {
      const target = join(workRoot, entry)
      await rm(target, { recursive: true, force: true }).catch(() => {})
      if (!removed.includes(target)) removed.push(target)
    }
  }

  // Prune después de borrar los directorios para que git olvide los worktrees huérfanos.
  for (const dir of repoDirs) {
    await git(['worktree', 'prune'], { cwd: dir }).catch(() => {})
  }

  return removed
}
