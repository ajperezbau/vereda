import { preflightSchema, type PreflightResult } from '#shared/schema'

export const usePreflightStore = defineStore('preflight', () => {
  const result = ref<PreflightResult | null>(null)
  const pending = ref(false)
  const error = ref<string | null>(null)

  const checks = computed(() => result.value?.checks ?? [])
  const errors = computed(() => checks.value.filter(c => c.status === 'error'))
  const warnings = computed(() => checks.value.filter(c => c.status === 'warn'))
  const ok = computed(() => result.value?.ok ?? false)

  async function refresh(): Promise<void> {
    pending.value = true
    error.value = null
    try {
      const data = await $fetch('/api/preflight')
      result.value = preflightSchema.parse(data)
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'No se pudo comprobar el entorno.'
    } finally {
      pending.value = false
    }
  }

  return { result, pending, error, checks, errors, warnings, ok, refresh }
})
