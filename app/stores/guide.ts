import {
  guideSchema,
  type Guide,
  type GuideProgress,
  type GuideStreamEvent
} from '#shared/schema'
import type { StoreError } from '~/utils/errors'

export const useGuideStore = defineStore('guide', () => {
  const repo = ref('')
  const number = ref(0)
  const headSha = ref('')
  const guide = ref<Guide | null>(null)
  const stopIndex = ref(0)
  const seen = ref<string[]>([])
  const generating = ref(false)
  const generateError = ref<StoreError | null>(null)
  const phase = ref('')
  const progressLog = ref<string[]>([])
  const loading = ref(false)

  let controller: AbortController | null = null
  let loadToken = 0

  const key = computed(() => (repo.value && number.value ? `${repo.value}#${number.value}` : ''))
  const stale = computed(() => Boolean(guide.value && headSha.value && guide.value.headSha !== headSha.value))
  const seenIds = computed(() => new Set(seen.value))
  const currentStop = computed(() => guide.value?.stops[stopIndex.value] ?? null)

  function cancel() {
    controller?.abort()
    controller = null
  }

  async function persistProgress(): Promise<void> {
    if (!repo.value || !number.value || !headSha.value || !guide.value) return
    if (guide.value.headSha !== headSha.value) return
    const record: GuideProgress = {
      key: progressStorageKey(repo.value, number.value, headSha.value),
      repo: repo.value,
      number: number.value,
      headSha: headSha.value,
      stopIndex: stopIndex.value,
      seen: [...seen.value],
      updatedAt: new Date().toISOString()
    }
    await putProgressRecord(record)
  }

  async function load(newRepo: string, newNumber: number, newHeadSha: string): Promise<void> {
    if (!newRepo || !newNumber || !newHeadSha) return
    const sameKey = repo.value === newRepo && number.value === newNumber && headSha.value === newHeadSha
    if (sameKey && (generating.value || loading.value)) return
    if (!sameKey && generating.value) cancel()

    const token = ++loadToken
    repo.value = newRepo
    number.value = newNumber
    headSha.value = newHeadSha
    loading.value = true
    if (!generating.value) {
      generateError.value = null
      progressLog.value = []
      phase.value = ''
    }

    try {
      const savedRecord = await getGuideRecord(guideStorageKey(newRepo, newNumber))
      let saved: Guide | null = null
      if (savedRecord) {
        const parsed = guideSchema.safeParse(savedRecord.guide)
        if (parsed.success) saved = parsed.data
      }
      const savedProgress = saved
        ? await getProgressRecord(progressStorageKey(newRepo, newNumber, newHeadSha))
        : undefined
      if (token !== loadToken) return

      guide.value = saved
      if (saved && savedProgress && savedProgress.headSha === newHeadSha) {
        stopIndex.value = Math.min(Math.max(0, savedProgress.stopIndex), Math.max(0, saved.stops.length - 1))
        seen.value = savedProgress.seen.filter(id => saved.stops.some(stop => stop.id === id))
      } else {
        stopIndex.value = 0
        seen.value = []
      }

      const current = guide.value?.stops[stopIndex.value]
      if (current && !seen.value.includes(current.id)) {
        seen.value = [...seen.value, current.id]
        void persistProgress()
      }
    } finally {
      if (token === loadToken) loading.value = false
    }
  }

  function setStop(index: number): void {
    const current = guide.value
    if (!current) return
    const clamped = Math.min(Math.max(0, index), current.stops.length - 1)
    stopIndex.value = clamped
    const stop = current.stops[clamped]
    if (stop && !seen.value.includes(stop.id)) {
      seen.value = [...seen.value, stop.id]
    }
    void persistProgress()
  }

  function next(): void {
    setStop(stopIndex.value + 1)
  }

  function prev(): void {
    setStop(stopIndex.value - 1)
  }

  function pushLog(message: string) {
    if (!message) return
    const last = progressLog.value[progressLog.value.length - 1]
    if (message !== last) {
      progressLog.value = [...progressLog.value.slice(-99), message]
    }
  }

  async function generate(options: { model?: string } = {}): Promise<void> {
    if (generating.value || !repo.value || !number.value) return
    const targetRepo = repo.value
    const targetNumber = number.value
    const targetKey = key.value

    controller = new AbortController()
    generating.value = true
    generateError.value = null
    progressLog.value = []
    phase.value = 'Preparando…'

    try {
      const response = await fetch(
        `/api/pr/${targetNumber}/guide?repo=${encodeURIComponent(targetRepo)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model: options.model ?? null }),
          signal: controller.signal
        }
      )

      if (!response.ok || !response.body) {
        let body: unknown = null
        try {
          body = await response.json()
        } catch {
          // respuesta sin JSON
        }
        const data = (body && typeof body === 'object' ? body : {}) as {
          message?: string
          statusMessage?: string
          data?: { code?: string }
        }
        generateError.value = {
          message: data.message || data.statusMessage || `El servidor respondió ${response.status}.`,
          ...(data.data?.code ? { code: data.data.code } : {}),
          statusCode: response.status
        }
        return
      }

      for await (const raw of readSseEvents(response)) {
        const event = raw as GuideStreamEvent
        if (!event || typeof event !== 'object') continue

        if (event.type === 'phase') {
          phase.value = event.message
          pushLog(event.message)
        } else if (event.type === 'progress') {
          pushLog(event.message)
        } else if (event.type === 'guide') {
          const parsed = guideSchema.parse(event.guide)
          await putGuideRecord({ key: targetKey, guide: parsed, savedAt: new Date().toISOString() })
          if (key.value === targetKey) {
            guide.value = parsed
            stopIndex.value = 0
            const first = parsed.stops[0]
            seen.value = first ? [first.id] : []
            await persistProgress()
          }
        } else if (event.type === 'error') {
          generateError.value = {
            message: event.message,
            ...(event.code ? { code: event.code } : {})
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        pushLog('Generación cancelada.')
      } else {
        generateError.value = toStoreError(err, 'No se pudo generar la guía.')
      }
    } finally {
      generating.value = false
      controller = null
    }
  }

  return {
    repo,
    number,
    headSha,
    guide,
    stopIndex,
    seen,
    generating,
    generateError,
    phase,
    progressLog,
    loading,
    key,
    stale,
    seenIds,
    currentStop,
    load,
    setStop,
    next,
    prev,
    generate,
    cancel
  }
})
