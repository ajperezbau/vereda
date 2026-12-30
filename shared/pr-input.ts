import { prRefSchema, type PrRef } from './schema'

/**
 * Acepta una URL de PR de GitHub o el atajo `owner/repo#123`
 * y devuelve la clave normalizada, o null si no se reconoce.
 */
export function parsePrInput(input: string): PrRef | null {
  const value = input.trim()
  if (!value) return null

  // https://github.com/owner/repo/pull/123 (con o sin esquema, www., barra final, /files…)
  const urlMatch = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/i.exec(value)
  if (urlMatch) {
    return normalize(urlMatch[1]!, urlMatch[2]!, urlMatch[3]!)
  }

  // owner/repo#123 o owner/repo/pull/123 o owner/repo/123
  const shortMatch = /^([\w.-]+)\/([\w.-]+)(?:#|\/pull\/|\/)(\d+)\/?$/.exec(value)
  if (shortMatch) {
    return normalize(shortMatch[1]!, shortMatch[2]!, shortMatch[3]!)
  }

  return null
}

function normalize(owner: string, repo: string, number: string): PrRef | null {
  const parsed = prRefSchema.safeParse({
    repo: `${owner}/${repo}`,
    number: Number(number)
  })
  return parsed.success ? parsed.data : null
}

export function prPath(key: PrRef): string {
  return `/pr/${key.number}?repo=${encodeURIComponent(key.repo)}`
}
