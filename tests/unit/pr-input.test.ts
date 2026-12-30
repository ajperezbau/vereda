import { describe, expect, it } from 'vitest'
import { parsePrInput, prPath } from '../../shared/pr-input'

describe('parsePrInput', () => {
  it('acepta URLs de GitHub completas', () => {
    expect(parsePrInput('https://github.com/acme/vereda/pull/42')).toEqual({ repo: 'acme/vereda', number: 42 })
    expect(parsePrInput('http://www.github.com/acme/vereda/pull/42/files')).toEqual({ repo: 'acme/vereda', number: 42 })
    expect(parsePrInput('github.com/acme/vereda/pull/42?tab=files#diff-1')).toEqual({ repo: 'acme/vereda', number: 42 })
    expect(parsePrInput('  https://github.com/acme/vereda/pull/42/  ')).toEqual({ repo: 'acme/vereda', number: 42 })
  })

  it('acepta el atajo owner/repo#número y variantes', () => {
    expect(parsePrInput('acme/vereda#42')).toEqual({ repo: 'acme/vereda', number: 42 })
    expect(parsePrInput('acme/vereda/pull/42')).toEqual({ repo: 'acme/vereda', number: 42 })
    expect(parsePrInput('acme/vereda/42')).toEqual({ repo: 'acme/vereda', number: 42 })
    expect(parsePrInput('my.org/my-repo#7')).toEqual({ repo: 'my.org/my-repo', number: 7 })
  })

  it('rechaza entradas inválidas', () => {
    expect(parsePrInput('')).toBeNull()
    expect(parsePrInput('42')).toBeNull()
    expect(parsePrInput('https://gitlab.com/acme/vereda/pull/42')).toBeNull()
    expect(parsePrInput('https://github.com/acme/vereda/issues/42')).toBeNull()
    expect(parsePrInput('acme/vereda#0')).toBeNull()
    expect(parsePrInput('sin-owner#12')).toBeNull()
  })

  it('prPath codifica el repo en la query', () => {
    expect(prPath({ repo: 'acme/vereda', number: 42 })).toBe('/pr/42?repo=acme%2Fvereda')
  })
})
