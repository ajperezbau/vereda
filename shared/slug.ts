/** Convierte un texto en un slug URL-friendly (minúsculas, sin acentos, con guiones). */
export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Devuelve un slug único frente a los ya usados, añadiendo un sufijo numérico. */
export function uniqueSlug(input: string, existing: Iterable<string>): string {
  const base = slugify(input) || 'item'
  const taken = new Set(existing)
  if (!taken.has(base)) return base
  let suffix = 2
  while (taken.has(`${base}-${suffix}`)) suffix++
  return `${base}-${suffix}`
}
