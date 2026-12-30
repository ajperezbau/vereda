import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AppLogo from '~/components/AppLogo.vue'

describe('AppLogo', () => {
  it('muestra la marca Vereda', async () => {
    const wrapper = await mountSuspended(AppLogo)
    expect(wrapper.text()).toContain('Vereda')
  })

  it('en modo compacto oculta el texto', async () => {
    const wrapper = await mountSuspended(AppLogo, { props: { compact: true } })
    expect(wrapper.text()).not.toContain('Vereda')
  })
})
