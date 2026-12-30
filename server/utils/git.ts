import { runCli, type CliResult, type RunCliOptions } from './runCli'

/**
 * Wrapper de `git` con argumentos en array. La lógica de clon bare, worktrees
 * y diff llega en la fase 1; aquí viven el runner y la versión para el preflight.
 */

export function git(args: readonly string[], options: RunCliOptions = {}): Promise<CliResult> {
  return runCli('git', args, { timeout: 60_000, ...options })
}

export async function gitVersion(): Promise<string> {
  const { stdout } = await git(['--version'])
  const match = /git version (\S+)/.exec(stdout)
  return match?.[1] ?? stdout.trim()
}
