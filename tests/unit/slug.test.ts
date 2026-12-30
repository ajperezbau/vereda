import { describe, expect, it } from 'vitest'
import { slugify, uniqueSlug } from '../../shared/slug'

describe('slugify', () => {
  it('pasa a minúsculas, quita acentos y separa con guiones', () => {
    expect(slugify('Revisión de PRs: cache + tour')).toBe('revision-de-prs-cache-tour')
    expect(slugify('  ¡Hola, mundo!  ')).toBe('hola-mundo')
    expect(slugify('año_nuevo.ts')).toBe('ano-nuevo-ts')
  })

  it('devuelve cadena vacía si no hay caracteres válidos', () => {
    expect(slugify('!!!')).toBe('')
  })
})

describe('uniqueSlug', () => {
  it('devuelve el slug base si está libre', () => {
    expect(uniqueSlug('Nueva Guía', ['otra-guia'])).toBe('nueva-guia')
  })

  it('añade sufijo numérico cuando ya existe', () => {
    expect(uniqueSlug('guia', ['guia'])).toBe('guia-2')
    expect(uniqueSlug('guia', ['guia', 'guia-2'])).toBe('guia-3')
  })

  it('usa "item" como base si el texto no produce slug', () => {
    expect(uniqueSlug('???', [])).toBe('item')
    expect(uniqueSlug('???', ['item'])).toBe('item-2')
  })
})
