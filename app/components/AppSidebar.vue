<script setup lang="ts">
import { prKeyToString, type PrSummary } from '#shared/schema'
import { parsePrInput, prPath } from '#shared/pr-input'

const route = useRoute()
const prList = usePrListStore()
const preflight = usePreflightStore()
const toast = useToast()
const shortcutsOpen = useShortcutsDialogState()

const openInput = ref('')
const openError = ref<string | null>(null)

onMounted(() => {
  preflight.refresh()
  prList.refresh()
})

const selectedKey = computed(() => {
  const number = Number(route.params.number)
  const repo = typeof route.query.repo === 'string' ? route.query.repo : ''
  if (!repo || !Number.isInteger(number) || number <= 0) return null
  return `${repo}#${number}`
})

async function openPr() {
  const parsed = parsePrInput(openInput.value)
  if (!parsed) {
    openError.value = 'No reconozco esa PR. Pega una URL de GitHub o usa owner/repo#123.'
    return
  }
  openError.value = null
  openInput.value = ''
  await navigateTo(prPath(parsed))
}

function openPrRow(pr: PrSummary) {
  navigateTo(prPath({ repo: pr.repo, number: pr.number }))
}

const preflightStatus = computed(() => {
  if (preflight.pending && !preflight.result && !preflight.error) {
    return { dot: 'bg-muted animate-pulse', label: 'Comprobando entorno…' }
  }
  if (preflight.error) return { dot: 'bg-error', label: 'Entorno no disponible' }
  if (!preflight.result) return { dot: 'bg-muted', label: 'Entorno sin comprobar' }
  if (preflight.ok) {
    const n = preflight.warnings.length
    return { dot: 'bg-success', label: n ? `Entorno OK · ${n} aviso${n === 1 ? '' : 's'}` : 'Entorno OK' }
  }
  const n = preflight.errors.length
  return { dot: 'bg-error', label: n === 1 ? '1 problema de entorno' : `${n} problemas de entorno` }
})

async function recheck() {
  await preflight.refresh()
  if (preflight.error) {
    toast.add({ title: 'No se pudo comprobar el entorno', description: preflight.error, color: 'error' })
  } else if (preflight.ok) {
    toast.add({
      title: 'Entorno listo',
      description: preflight.warnings.length
        ? 'Hay avisos; revisa el detalle en el panel principal.'
        : 'gh, opencode y git responden correctamente.',
      color: preflight.warnings.length ? 'warning' : 'success'
    })
  } else {
    toast.add({
      title: 'Hay problemas de entorno',
      description: `Revisa el detalle en el panel principal: ${preflight.errors.map(e => e.label).join(', ')}.`,
      color: 'error'
    })
  }
}
</script>

<template>
  <aside class="flex w-[300px] shrink-0 flex-col border-r border-default bg-elevated/40">
    <div class="flex h-14 items-center justify-between gap-2 border-b border-default px-4">
      <NuxtLink
        to="/"
        class="rounded-md focus-visible:outline-2 focus-visible:outline-primary"
        aria-label="Vereda, inicio"
      >
        <AppLogo />
      </NuxtLink>
      <div class="flex items-center gap-1">
        <UColorModeButton size="sm" />
        <UButton
          icon="i-lucide-keyboard"
          color="neutral"
          variant="ghost"
          size="sm"
          aria-label="Atajos de teclado"
          @click="shortcutsOpen = true"
        />
      </div>
    </div>

    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
      <form
        class="mb-4"
        @submit.prevent="openPr"
      >
        <UInput
          v-model="openInput"
          size="sm"
          placeholder="URL de PR o owner/repo#123"
          icon="i-lucide-link"
          class="w-full"
          aria-label="Abrir PR por URL o número"
          :ui="{ trailing: 'pe-1' }"
          @update:model-value="openError = null"
        >
          <template #trailing>
            <UButton
              type="submit"
              icon="i-lucide-arrow-right"
              size="xs"
              color="primary"
              variant="subtle"
              square
              aria-label="Abrir PR"
            />
          </template>
        </UInput>
        <p
          v-if="openError"
          class="mt-1.5 px-1 text-[11px] text-error"
        >
          {{ openError }}
        </p>
      </form>

      <div class="mb-2 flex items-center justify-between px-1">
        <h2 class="text-xs font-semibold tracking-wider text-dimmed uppercase">
          Pendientes de review
        </h2>
        <div class="flex items-center gap-0.5">
          <UBadge
            v-if="prList.prs.length"
            :label="String(prList.prs.length)"
            color="neutral"
            variant="subtle"
            size="xs"
          />
          <UButton
            icon="i-lucide-refresh-cw"
            color="neutral"
            variant="ghost"
            size="xs"
            aria-label="Recargar PRs"
            :loading="prList.pending"
            @click="prList.refresh()"
          />
        </div>
      </div>

      <div
        v-if="!prList.loaded && prList.pending"
        class="flex flex-col gap-2"
        aria-busy="true"
      >
        <div
          v-for="i in 3"
          :key="i"
          class="rounded-lg border border-transparent px-3 py-3"
        >
          <div class="h-2.5 w-24 animate-pulse rounded bg-elevated" />
          <div class="mt-2 h-3.5 w-full animate-pulse rounded bg-elevated" />
          <div class="mt-1.5 h-3.5 w-2/3 animate-pulse rounded bg-elevated" />
        </div>
      </div>

      <div
        v-else-if="prList.error"
        class="rounded-xl border border-error/30 bg-error/5 px-3 py-5 text-center"
      >
        <UIcon
          name="i-lucide-triangle-alert"
          class="mx-auto size-5 text-error"
        />
        <p class="mt-2 text-xs font-medium text-highlighted">
          No se pudieron cargar las PRs
        </p>
        <p class="mt-1 text-[11px] text-balance text-muted">
          {{ prList.error.message }}
        </p>
        <UButton
          label="Reintentar"
          size="xs"
          color="neutral"
          variant="subtle"
          class="mt-2.5"
          @click="prList.refresh()"
        />
      </div>

      <ul
        v-else-if="prList.prs.length"
        class="flex flex-col gap-1"
      >
        <li
          v-for="pr in prList.prs"
          :key="prKeyToString(pr)"
        >
          <button
            type="button"
            class="w-full cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-colors"
            :class="selectedKey === prKeyToString(pr)
              ? 'border-primary/40 bg-primary/10'
              : 'border-transparent hover:bg-elevated'"
            :aria-current="selectedKey === prKeyToString(pr) ? 'true' : undefined"
            @click="openPrRow(pr)"
          >
            <div class="flex items-center gap-1.5 text-[11px] text-dimmed">
              <span class="truncate font-mono">{{ pr.repo }}#{{ pr.number }}</span>
              <UBadge
                v-if="pr.isDraft"
                label="borrador"
                color="neutral"
                variant="subtle"
                size="xs"
              />
              <span class="ms-auto shrink-0">{{ formatRelativeTime(pr.updatedAt) }}</span>
            </div>
            <p class="mt-1 line-clamp-2 text-sm leading-snug font-medium text-highlighted">
              {{ pr.title }}
            </p>
            <div class="mt-1.5 flex items-center gap-2 text-[11px] text-muted">
              <span class="grid size-4 shrink-0 place-items-center rounded-full bg-elevated text-[10px] font-semibold text-toned">
                {{ pr.author.login.slice(0, 1).toUpperCase() }}
              </span>
              <span class="truncate">{{ pr.author.login }}</span>
              <span
                v-if="pr.additions || pr.deletions"
                class="ml-auto shrink-0 font-mono"
              >
                <span class="text-success">+{{ pr.additions }}</span>
                <span class="text-error"> −{{ pr.deletions }}</span>
              </span>
            </div>
          </button>
        </li>
      </ul>

      <div
        v-else
        class="rounded-xl border border-dashed border-default px-4 py-8 text-center"
      >
        <UIcon
          name="i-lucide-inbox"
          class="mx-auto size-6 text-dimmed"
        />
        <p class="mt-2.5 text-sm font-medium text-highlighted">
          Sin PRs pendientes
        </p>
        <p class="mt-1 text-xs leading-relaxed text-muted">
          Pega arriba la URL de una PR para revisarla, o espera a que te pidan review.
        </p>
      </div>
    </div>

    <div class="border-t border-default p-2">
      <button
        type="button"
        class="group flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-elevated"
        :title="preflight.error ?? (preflight.result ? 'Volver a comprobar el entorno' : 'Comprobar el entorno')"
        @click="recheck"
      >
        <span
          class="size-2 shrink-0 rounded-full"
          :class="preflightStatus.dot"
        />
        <span class="flex-1 truncate text-muted group-hover:text-toned">{{ preflightStatus.label }}</span>
        <UIcon
          name="i-lucide-refresh-cw"
          class="size-3.5 shrink-0 text-dimmed"
          :class="preflight.pending ? 'animate-spin' : ''"
        />
      </button>
    </div>
  </aside>
</template>
