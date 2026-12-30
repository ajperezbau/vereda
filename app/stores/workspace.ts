import { prKeyToString, type PrSummary } from '#shared/schema'
import { PR_FIXTURES } from '~/utils/fixtures'

export type WorkspaceTab = 'guide' | 'files' | 'conversation'

export const useWorkspaceStore = defineStore('workspace', () => {
  const prs = ref<PrSummary[]>([])
  const selectedKey = ref<string | null>(null)
  const activeTab = ref<WorkspaceTab>('guide')
  const isFixtureMode = ref(false)

  const selectedPr = computed<PrSummary | null>(() => {
    if (!selectedKey.value) return null
    return prs.value.find(pr => prKeyToString(pr) === selectedKey.value) ?? null
  })

  function select(pr: PrSummary) {
    selectedKey.value = prKeyToString(pr)
    activeTab.value = 'guide'
  }

  function clearSelection() {
    selectedKey.value = null
  }

  /** Carga PRs de ejemplo (solo para inspeccionar el layout mientras la API llega en la fase 1). */
  function loadFixtures() {
    isFixtureMode.value = true
    prs.value = PR_FIXTURES
    if (!selectedKey.value) selectedKey.value = prKeyToString(PR_FIXTURES[0]!)
  }

  function exitFixtures() {
    isFixtureMode.value = false
    prs.value = []
    selectedKey.value = null
  }

  return { prs, selectedKey, activeTab, isFixtureMode, selectedPr, select, clearSelection, loadFixtures, exitFixtures }
})
