import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import GuideTestPanel from '~/components/GuideTestPanel.vue'
import type { DiffFile, TestRef } from '#shared/schema'

const files: DiffFile[] = [{
  path: 'tests/a.test.ts',
  oldPath: null,
  newPath: 'tests/a.test.ts',
  status: 'added',
  binary: false,
  additions: 3,
  deletions: 0,
  hunks: [{
    header: '@@ -0,0 +1,3 @@',
    oldStart: 0,
    oldLines: 0,
    newStart: 1,
    newLines: 3,
    lines: [
      { type: 'add', content: 'import { a } from \'../src/a\'', newLine: 1 },
      { type: 'add', content: 'it(\'suma bien\', () => {', newLine: 2 },
      { type: 'add', content: '  expect(a).toBe(1)', newLine: 3 }
    ]
  }]
}, {
  path: 'tests/legacy.test.ts',
  oldPath: 'tests/legacy.test.ts',
  newPath: null,
  status: 'deleted',
  binary: false,
  additions: 0,
  deletions: 2,
  hunks: [{
    header: '@@ -1,2 +0,0 @@',
    oldStart: 1,
    oldLines: 2,
    newStart: 0,
    newLines: 0,
    lines: [
      { type: 'del', content: 'it(\'viejo\', () => {})', oldLine: 1 },
      { type: 'del', content: '})', oldLine: 2 }
    ]
  }]
}]

const sha = 'a'.repeat(40)

function makeTest(overrides: Partial<TestRef> = {}): TestRef {
  return {
    path: 'tests/a.test.ts',
    side: 'new',
    start: 1,
    end: 3,
    caption: 'Cubre la suma',
    forExcerpt: 0,
    source: 'import',
    ...overrides
  }
}

describe('GuideTestPanel', () => {
  it('muestra ruta, nombre del test, origen, caption, diff y enlace a GitHub', async () => {
    const wrapper = await mountSuspended(GuideTestPanel, {
      props: {
        tests: [makeTest()],
        files,
        repo: 'acme/demo',
        headSha: sha,
        prNumber: 128
      }
    })

    const text = wrapper.text()
    expect(text).toContain('tests/a.test.ts')
    expect(text).toContain('suma bien')
    expect(text).toContain('Cubre la suma')
    expect(text).toContain('Imports')
    expect(text).toContain('expect(a).toBe(1)')

    const link = wrapper.find('a[aria-label="Abrir test en GitHub"]')
    expect(link.attributes('href')).toBe(`https://github.com/acme/demo/blob/${sha}/tests/a.test.ts#L1`)
    expect(link.attributes('target')).toBe('_blank')
  })

  it('emite open-file al pulsar Abrir', async () => {
    const wrapper = await mountSuspended(GuideTestPanel, {
      props: { tests: [makeTest({ source: 'agent' })], files, repo: 'acme/demo', headSha: sha, prNumber: 128 }
    })
    expect(wrapper.text()).toContain('Agente')
    const button = wrapper.find('button[aria-label="Abrir tests/a.test.ts en Archivos"]')
    await button.trigger('click')
    expect(wrapper.emitted('open-file')?.[0]).toEqual(['tests/a.test.ts'])
  })

  it('enlaza al diff de la PR para tests del lado old y no revienta sin repo', async () => {
    const old = await mountSuspended(GuideTestPanel, {
      props: {
        tests: [makeTest({ path: 'tests/legacy.test.ts', side: 'old', start: 1, end: 2, source: 'naming' })],
        files,
        repo: 'acme/demo',
        headSha: sha,
        prNumber: 128
      }
    })
    expect(old.find('a[aria-label="Abrir test en GitHub"]').attributes('href')).toBe('https://github.com/acme/demo/pull/128/files')
    expect(old.text()).toContain('Convención')

    const noRepo = await mountSuspended(GuideTestPanel, { props: { tests: [makeTest()], files } })
    expect(noRepo.find('a[aria-label="Abrir test en GitHub"]').exists()).toBe(false)
  })

  it('no pinta tarjetas si el test no resuelve líneas en el diff', async () => {
    const wrapper = await mountSuspended(GuideTestPanel, {
      props: { tests: [makeTest({ path: 'tests/no-existe.test.ts' })], files, repo: 'acme/demo', headSha: sha }
    })
    expect(wrapper.findAll('article')).toHaveLength(0)
  })
})
