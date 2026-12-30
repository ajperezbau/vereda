export interface StoreError {
  message: string
  code?: string
  statusCode?: number
}

/** Normaliza errores de `$fetch` (H3) a algo que la UI pueda mostrar. */
export function toStoreError(error: unknown, fallback: string): StoreError {
  if (error && typeof error === 'object') {
    const err = error as {
      statusCode?: number
      message?: string
      data?: {
        message?: string
        statusMessage?: string
        data?: { code?: string }
      }
    }
    const message = err.data?.message || err.data?.statusMessage || err.message || fallback
    const code = err.data?.data?.code
    return {
      message,
      ...(code ? { code } : {}),
      ...(typeof err.statusCode === 'number' ? { statusCode: err.statusCode } : {})
    }
  }
  return { message: fallback }
}

export function helpForErrorCode(code?: string): string | undefined {
  if (code === 'not-authenticated') return 'Ejecuta `gh auth login` en tu terminal y vuelve a intentarlo.'
  if (code === 'not-installed') return 'Instala GitHub CLI (https://cli.github.com) y autentícate con `gh auth login`.'
  if (code === 'rate-limit') return 'Espera unos minutos antes de volver a intentarlo.'
  if (code === 'not-found') return 'Comprueba que la URL de la PR es correcta y que tienes acceso al repositorio.'
  if (code === 'network') return 'Revisa tu conexión con GitHub e inténtalo de nuevo.'
  if (code === 'guide-invalid') return 'El agente devolvió una guía que no encaja con el diff. Prueba a regenerarla o a usar otro modelo.'
  if (code === 'timeout') return 'El agente agotó el tiempo (15 min). Prueba con un modelo más rápido o una PR más pequeña.'
  if (code === 'harness') return 'Revisa el preflight del entorno (opencode 2.x y sesión) y vuelve a intentarlo.'
  return undefined
}
