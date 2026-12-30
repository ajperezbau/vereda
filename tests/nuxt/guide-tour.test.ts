import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import GuideTour from '~/components/GuideTour.vue'
import { guideSchema, type DiffFile } from '#shared/schema'

const guide = guideSchema.parse({
  version: 1,
  headSha: 'a'.repeat(40),
  generatedAt: '2026-12-30T12:00:00.000Z',
  title: 'Guía de prueba',
  summary: 'Resumen general de la guía.',
  stops: [
    {
      id: 's1',
      title: 'Parada uno',
      summary: 'Resumen de la parada uno.',
      attention: 'Cuidado con este cambio.',
      excerpts: [{ path: 'src/a.ts', side: 'new', start: 1, end: 2, caption: 'Bloque clave' }],
      files: ['src/b.ts'],
      notes: [{ body: 'Nota uno', path: 'src/a.ts', side: 'new', line: 1 }],
      questions: ['¿Pregunta uno?']
    },
    {
      id: 's2',
      title: 'Parada dos',
      summary: 'Resumen de la parada dos.',
      excerpts: [{ path: 'src/a.ts', side: 'new', start: 3, end: 3 }],
      files: [],
      notes: [],
      questions: []
    }
  ]
})

const files: DiffFile[] = [
  {
    path: 'src/a.ts',
    oldPath: 'src/a.ts',
    newPath: 'src/a.ts',
    status: 'modified',
    binary: false,
    additions: 2,
    deletions: 0,
    hunks: [{
      header: '@@ -1,2 +1,4 @@',
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 4,
      lines: [
        { type: 'context', content: 'const a = 1', oldLine: 1, newLine: 1 },
        { type: 'add', content: 'const b = 3', newLine: 2 },
        { type: 'add', content: 'const c = 4', newLine: 3 },
        { type: 'context', content: 'export default a', oldLine: 2, newLine: 4 }
      ]
    }]
  },
  {
    path: 'src/b.ts',
    oldPath: null,
    newPath: 'src/b.ts',
    status: 'added',
    binary: false,
    additions: 1,
    deletions: 0,
    hunks: [{
      header: '@@ -0,0 +1 @@',
      oldStart: 0,
      oldLines: 0,
      newStart: 1,
      newLines: 1,
      lines: [{ type: 'add', content: 'export const b = 2', newLine: 1 }]
    }]
  }
]

function mountTour(index = 0) {
  return mountSuspended(GuideTour, {
    props: { guide, files, index, seen: ['s1'] }
  })
}

beforeEach(() => {
  localStorage.removeItem('vereda:tour-show-tests')
})

afterEach(() => {
  document.querySelectorAll('input[data-test]').forEach(el => el.remove())
  localStorage.removeItem('vereda:tour-show-tests')
})

describe('GuideTour', () => {
  it('muestra la parada actual con extracto, aviso, notas, archivos y preguntas', async () => {
    const wrapper = await mountTour(0)
    const text = wrapper.text()
    expect(text).toContain('Parada uno')
    expect(text).toContain('Resumen de la parada uno.')
    expect(text).toContain('Requiere atención')
    expect(text).toContain('Cuidado con este cambio.')
    expect(text).toContain('Bloque clave')
    expect(text).toContain('const b = 3')
    expect(text).toContain('Nota uno')
    expect(text).toContain('src/b.ts')
    expect(text).toContain('¿Pregunta uno?')
    expect(text).toContain('Sin tests en esta PR para este bloque')
    expect(text).toContain('1 de 2 paradas visitadas')
    expect(wrapper.find('[aria-current="step"]').text()).toContain('Parada uno')
  })

  it('emite navigate al pulsar los botones', async () => {
    const wrapper = await mountTour(0)
    const next = wrapper.findAll('button').find(button => button.text().includes('Siguiente'))
    await next!.trigger('click')
    expect(wrapper.emitted('navigate')?.[0]).toEqual([1])

    const wrapper2 = await mountTour(1)
    const prev = wrapper2.findAll('button').find(button => button.text().includes('Anterior'))
    await prev!.trigger('click')
    expect(wrapper2.emitted('navigate')?.[0]).toEqual([0])
  })

  it('emite open-file desde el extracto y desde "también en esta parada"', async () => {
    const wrapper = await mountTour(0)
    const open = wrapper.findAll('button').find(button => button.text().includes('Abrir archivo'))
    await open!.trigger('click')
    expect(wrapper.emitted('open-file')?.[0]).toEqual(['src/a.ts'])

    const chip = wrapper.findAll('button').find(button => button.text().trim() === 'src/b.ts')
    await chip!.trigger('click')
    expect(wrapper.emitted('open-file')?.[1]).toEqual(['src/b.ts'])
  })

  it('muestra/oculta el panel de tests con el botón y con la tecla T', async () => {
    const wrapper = await mountTour(0)
    expect(wrapper.text()).toContain('Sin tests en esta PR para este bloque')
    expect(wrapper.find('button[aria-pressed="true"]').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 't' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('Sin tests en esta PR para este bloque')
    expect(wrapper.find('button[aria-pressed="false"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Tests ocultos')
    expect(localStorage.getItem('vereda:tour-show-tests')).toBe('0')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'T' }))
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('Sin tests en esta PR para este bloque')

    const toggle = wrapper.findAll('button').find(button => button.attributes('aria-pressed') === 'true')
    await toggle!.trigger('click')
    expect(wrapper.text()).not.toContain('Sin tests en esta PR para este bloque')

    // Con foco en un input, T no cambia la visibilidad
    const input = document.createElement('input')
    input.dataset.test = '1'
    document.body.appendChild(input)
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('Sin tests en esta PR para este bloque')
    wrapper.unmount()
  })

  it('navega con →/J y ←/K ignorando modificadores, inputs y diálogos', async () => {
    const wrapper = await mountTour(0)
    const count = () => wrapper.emitted('navigate')?.length ?? 0

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(count()).toBe(1)
    expect(wrapper.emitted('navigate')?.[0]).toEqual([1])

    // En la última parada, → no emite; ←/K sí
    await wrapper.setProps({ index: 1 })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(count()).toBe(1)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }))
    expect(count()).toBe(2)
    expect(wrapper.emitted('navigate')?.[1]).toEqual([0])

    // Con modificador se ignora
    await wrapper.setProps({ index: 0 })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', ctrlKey: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', metaKey: true }))
    expect(count()).toBe(2)

    // En la primera parada, ← no emite
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    expect(count()).toBe(2)

    // Con foco en un input se ignora
    const input = document.createElement('input')
    input.dataset.test = '1'
    document.body.appendChild(input)
    input.focus()
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(count()).toBe(2)

    // Con un diálogo abierto se ignora
    input.remove()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    expect(count()).toBe(2)
    dialog.remove()

    // J funciona de nuevo
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }))
    expect(count()).toBe(3)
    expect(wrapper.emitted('navigate')?.[2]).toEqual([1])
    wrapper.unmount()
  })
})
