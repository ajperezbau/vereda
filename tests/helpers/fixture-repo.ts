import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { git, repoCacheDir } from '../../server/utils/git'

export interface FixtureRepo {
  root: string
  headSha: string
  baseSha: string
  cleanup: () => Promise<void>
}

async function commit(cwd: string, message: string) {
  await git([
    '-c', 'user.name=Test',
    '-c', 'user.email=test@example.com',
    '-c', 'commit.gpgsign=false',
    'commit', '-m', message
  ], { cwd })
}

/**
 * Crea un repo git local con una rama feature y un ref `refs/pull/<n>/head`
 * en un remoto bare, igual que GitHub. Si `seedCacheRepo` se indica, deja
 * además un clon bare en la caché de vereda listo para `getPrDiff` (requiere
 * que `VEREDA_CACHE_DIR` ya esté definido).
 */
export async function createPrFixtureRepo(
  prNumber: number,
  options: { seedCacheRepo?: string, includeTest?: boolean } = {}
): Promise<FixtureRepo> {
  const root = await mkdtemp(join(tmpdir(), 'vereda-fixture-'))
  const src = join(root, 'src')
  await mkdir(src, { recursive: true })

  await git(['init', '-b', 'main'], { cwd: src })
  await writeFile(join(src, 'README.md'), 'base\n')
  await git(['add', '.'], { cwd: src })
  await commit(src, 'base')
  const baseSha = (await git(['rev-parse', 'HEAD'], { cwd: src })).stdout.trim()

  await git(['checkout', '-b', 'feature'], { cwd: src })
  await writeFile(join(src, 'README.md'), 'base\nchanged\n')
  await writeFile(join(src, 'new.ts'), 'export const x = 1\n')
  if (options.includeTest) {
    await mkdir(join(src, 'tests/unit'), { recursive: true })
    await writeFile(
      join(src, 'tests/unit/new.test.ts'),
      'import { x } from \'../../new\'\nit(\'expone x\', () => {\n  expect(x).toBe(1)\n})\n'
    )
  }
  await git(['add', '.'], { cwd: src })
  await commit(src, 'feature')
  const headSha = (await git(['rev-parse', 'HEAD'], { cwd: src })).stdout.trim()

  const originBare = join(root, 'origin.git')
  await git(['clone', '--bare', src, originBare], { cwd: root })
  await git(['update-ref', `refs/pull/${prNumber}/head`, headSha], { cwd: originBare })

  if (options.seedCacheRepo) {
    const cacheDir = repoCacheDir(options.seedCacheRepo)
    await mkdir(dirname(cacheDir), { recursive: true })
    await git(['clone', '--bare', originBare, cacheDir], { cwd: root })
  }

  return { root, headSha, baseSha, cleanup: () => rm(root, { recursive: true, force: true }) }
}
