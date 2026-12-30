import { prDetailSchema, type PrDetail } from '#shared/schema'
import type { StoreError } from '~/utils/errors'

export const usePrDetailStore = defineStore('pr-detail', () => {
  const detail = ref<PrDetail | null>(null)
  const pending = ref(false)
  const error = ref<StoreError | null>(null)
  const currentKey = ref<string | null>(null)
  let requestId = 0

  async function load(repo: string, number: number) {
    const key = `${repo}#${number}`
    const id = ++requestId
    if (currentKey.value !== key) {
      detail.value = null
    }
    currentKey.value = key
    pending.value = true
    error.value = null

    try {
      const data = await $fetch(`/api/pr/${number}`, { query: { repo } })
      if (id !== requestId) return
      detail.value = prDetailSchema.parse(data)
    } catch (err) {
      if (id !== requestId) return
      detail.value = null
      error.value = toStoreError(err, 'No se pudo cargar la PR.')
    } finally {
      if (id === requestId) pending.value = false
    }
  }

  function reset() {
    requestId++
    detail.value = null
    pending.value = false
    error.value = null
    currentKey.value = null
  }

  return { detail, pending, error, currentKey, load, reset }
})
