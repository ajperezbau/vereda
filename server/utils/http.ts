import { createError } from 'h3'
import { CliError } from './runCli'
import { GhError } from './gh'
import { GuideError } from './guide'

const STATUS_BY_GH_CODE = {
  'not-installed': 503,
  'not-authenticated': 401,
  'rate-limit': 429,
  'not-found': 404,
  'network': 502,
  'unknown': 500
} as const

/** Traduce errores internos (gh, git, cli) a errores HTTP con mensaje claro. */
export function toHttpError(error: unknown): ReturnType<typeof createError> {
  if (error instanceof GhError) {
    return createError({
      statusCode: STATUS_BY_GH_CODE[error.code] ?? 500,
      statusMessage: error.message,
      message: error.message,
      data: { code: error.code }
    })
  }
  if (error instanceof GuideError) {
    return createError({
      statusCode: 422,
      statusMessage: error.message,
      message: error.message,
      data: { code: 'guide-invalid' }
    })
  }
  if (error instanceof CliError) {
    return createError({
      statusCode: error.timedOut ? 504 : 500,
      statusMessage: error.message,
      message: error.message,
      data: { code: error.timedOut ? 'timeout' : 'harness' }
    })
  }
  if (error && typeof error === 'object' && 'statusCode' in error) {
    return error as ReturnType<typeof createError>
  }
  return createError({
    statusCode: 500,
    statusMessage: 'Error inesperado',
    message: error instanceof Error ? error.message : String(error),
    data: { code: 'unknown' }
  })
}
