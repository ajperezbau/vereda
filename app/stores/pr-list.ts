import { prListResultSchema, type PrSummary } from '#shared/schema'
import type { StoreError } from '~/utils/errors'

export const usePrListStore = defineStore('pr-list', () => {
  const prs = ref<PrSummary[]>([])
  const pending = ref(false)
  const loaded = ref(false)
  const error = ref<StoreError | null>(null)

  async function refresh() {
    pending.value = true
    error.value = null
    try {
      const data = await $fetch('/api/prs')
      prs.value = prListResultSchema.parse(data).prs
    } catch (err) {
      prs.value = []
      error.value = toStoreError(err, 'No se pudieron cargar las PRs pendientes.')
    } finally {
      pending.value = false
      loaded.value = true
    }
  }

  return { prs, pending, loaded, error, refresh }
})
