import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createWorktree,
  getPrDiff,
  git,
  removeWorktree,
  repoCacheDir,
  sweepOrphanWorktrees,
  worktreesRoot
} from '../../server/utils/git'
import { parseUnifiedDiff } from '../../shared/diff'
import { createPrFixtureRepo, type FixtureRepo } from '../helpers/fixture-repo'

let fixture: FixtureRepo
let cacheDir: string
const previousCache = process.env.VEREDA_CACHE_DIR

beforeAll(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'vereda-git-cache-'))
  process.env.VEREDA_CACHE_DIR = cacheDir
  fixture = await createPrFixtureRepo(128, { seedCacheRepo: 'acme/demo' })
})

afterAll(async () => {
  if (previousCache === undefined) delete process.env.VEREDA_CACHE_DIR
  else process.env.VEREDA_CACHE_DIR = previousCache
  await fixture?.cleanup()
  await rm(cacheDir, { recursive: true, force: true }).catch(() => {})
})

describe('getPrDiff con repo fixture real', () => {
  it('trae refs/pull/N/head, calcula merge-base y devuelve el diff', async () => {
    const result = await getPrDiff('acme/demo', 128, 'main')
    expect(result.headSha).toBe(fixture.headSha)
    expect(result.baseSha).toBe(fixture.baseSha)

    const parsed = parseUnifiedDiff(result.raw)
    expect(parsed.files.map(f => [f.path, f.status])).toEqual([
      ['README.md', 'modified'],
      ['new.ts', 'added']
    ])
    expect(parsed.files[0]!.hunks[0]!.lines.map(l => [l.type, l.content])).toEqual([
      ['context', 'base'],
      ['add', 'changed']
    ])
    expect(parsed.files[1]!.hunks[0]!.lines[0]!.content).toBe('export const x = 1')
  })
})

describe('worktrees temporales', () => {
  it('createWorktree y removeWorktree no dejan rastro', async () => {
    const repoDir = repoCacheDir('acme/demo')
    const wt = await createWorktree(repoDir, fixture.headSha, 'acme-demo-pr128')
    expect(wt.startsWith(worktreesRoot())).toBe(true)
    expect(await readFile(join(wt, 'new.ts'), 'utf8')).toBe('export const x = 1\n')

    const list = (await git(['worktree', 'list', '--porcelain'], { cwd: repoDir })).stdout
    expect(list).toContain(wt)

    await removeWorktree(repoDir, wt)
    expect(existsSync(wt)).toBe(false)
    const after = (await git(['worktree', 'list', '--porcelain'], { cwd: repoDir })).stdout
    expect(after).not.toContain(wt)
  })

  it('sweepOrphanWorktrees limpia los worktrees huérfanos', async () => {
    const repoDir = repoCacheDir('acme/demo')
    const wt1 = await createWorktree(repoDir, fixture.headSha, 'orphan-1')
    const wt2 = await createWorktree(repoDir, fixture.headSha, 'orphan-2')
    const realWt1 = await realpath(wt1)
    const realWt2 = await realpath(wt2)

    const removed = await sweepOrphanWorktrees()
    expect(removed).toEqual(expect.arrayContaining([realWt1, realWt2]))
    expect(existsSync(wt1)).toBe(false)
    expect(existsSync(wt2)).toBe(false)

    const list = (await git(['worktree', 'list', '--porcelain'], { cwd: repoDir })).stdout
    expect(list).not.toContain(wt1)
    expect(list).not.toContain(wt2)
  })
})
