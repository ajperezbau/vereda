<script setup lang="ts">
import { prKeyToString, type PrSummary } from '#shared/schema'

const workspace = useWorkspaceStore()
const preflight = usePreflightStore()
const toast = useToast()
const shortcutsOpen = useShortcutsDialogState()

const isDev = import.meta.dev

onMounted(() => {
  preflight.refresh()
})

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

function onSelect(pr: PrSummary) {
  workspace.select(pr)
}
</script>

<template>
  <aside class="flex w-[300px] shrink-0 flex-col border-r border-default bg-elevated/40">
    <div class="flex h-14 items-center justify-between gap-2 border-b border-default px-4">
      <AppLogo />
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

    <div class="flex flex-1 flex-col overflow-y-auto p-3">
      <div class="mb-2 flex items-center justify-between px-1">
        <h2 class="text-xs font-semibold tracking-wider text-dimmed uppercase">
          Pendientes de review
        </h2>
        <UBadge
          v-if="workspace.prs.length"
          :label="String(workspace.prs.length)"
          color="neutral"
          variant="subtle"
          size="xs"
        />
      </div>

      <ul
        v-if="workspace.prs.length"
        class="flex flex-col gap-1"
      >
        <li
          v-for="pr in workspace.prs"
          :key="prKeyToString(pr)"
        >
          <button
            type="button"
            class="w-full cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-colors"
            :class="workspace.selectedKey === prKeyToString(pr)
              ? 'border-primary/40 bg-primary/10'
              : 'border-transparent hover:bg-elevated'"
            :aria-current="workspace.selectedKey === prKeyToString(pr) ? 'true' : undefined"
            @click="onSelect(pr)"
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
            </div>
            <p class="mt-1 line-clamp-2 text-sm leading-snug font-medium text-highlighted">
              {{ pr.title }}
            </p>
            <div class="mt-1.5 flex items-center gap-2 text-[11px] text-muted">
              <span class="grid size-4 shrink-0 place-items-center rounded-full bg-elevated text-[10px] font-semibold text-toned">
                {{ pr.author.login.slice(0, 1).toUpperCase() }}
              </span>
              <span class="truncate">{{ pr.author.login }}</span>
              <span class="ml-auto shrink-0 font-mono">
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
          Las PRs que te piden review aparecerán aquí al conectar con GitHub.
        </p>
      </div>

      <UButton
        v-if="isDev || workspace.isFixtureMode"
        block
        color="neutral"
        variant="subtle"
        size="xs"
        class="mt-3"
        :icon="workspace.isFixtureMode ? 'i-lucide-x' : 'i-lucide-flask-conical'"
        :label="workspace.isFixtureMode ? 'Salir de datos de ejemplo' : 'Ver con datos de ejemplo'"
        @click="workspace.isFixtureMode ? workspace.exitFixtures() : workspace.loadFixtures()"
      />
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
