import { sweepOrphanWorktrees } from '../utils/git'

/** Barre worktrees temporales huérfanos (de ejecuciones anteriores) al arrancar. */
export default defineNitroPlugin(() => {
  sweepOrphanWorktrees().catch(() => {
    // nunca debe impedir que arranque el servidor
  })
})
