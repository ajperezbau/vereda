<script setup lang="ts">
import type { PrSummary } from '#shared/schema'

const props = defineProps<{ pr: PrSummary }>()
const workspace = useWorkspaceStore()

const tabs = [
  { label: 'Guía', icon: 'i-lucide-map', value: 'guide' as const, slot: 'guide' as const },
  { label: 'Archivos', icon: 'i-lucide-files', value: 'files' as const, slot: 'files' as const },
  { label: 'Conversación', icon: 'i-lucide-messages-square', value: 'conversation' as const, slot: 'conversation' as const }
]

const authorName = computed(() => props.pr.author.name ?? props.pr.author.login)
</script>

<template>
  <div class="flex-1 min-h-0 flex flex-col">
    <header class="border-b border-default px-6 py-5">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="flex items-center gap-2 text-xs text-dimmed">
            <UIcon
              name="i-lucide-git-pull-request"
              class="size-3.5"
            />
            <span class="truncate">{{ pr.repo }}</span>
            <span class="text-muted">#{{ pr.number }}</span>
            <UBadge
              v-if="pr.isDraft"
              label="Borrador"
              color="neutral"
              variant="subtle"
              size="xs"
            />
          </div>

          <h1 class="mt-1 text-lg font-semibold text-highlighted truncate">
            {{ pr.title }}
          </h1>

          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span class="inline-flex items-center gap-1.5">
              <UIcon
                name="i-lucide-user"
                class="size-3.5"
              />
              {{ authorName }}
            </span>
            <span class="inline-flex items-center gap-1.5 font-mono">
              <UIcon
                name="i-lucide-git-branch"
                class="size-3.5"
              />
              {{ pr.baseRefName }} ← {{ pr.headRefName }}
            </span>
            <span class="inline-flex items-center gap-2 font-mono">
              <span class="text-success">+{{ pr.additions }}</span>
              <span class="text-error">−{{ pr.deletions }}</span>
              <span class="font-sans">{{ pr.changedFiles }} archivos</span>
            </span>
          </div>
        </div>
      </div>
    </header>

    <UTabs
      v-model="workspace.activeTab"
      :items="tabs"
      variant="link"
      class="flex-1 min-h-0 flex flex-col"
      :ui="{
        list: 'px-6 border-b border-default',
        content: 'flex-1 min-h-0 overflow-y-auto'
      }"
    >
      <template #guide>
        <div class="grid place-items-center h-full px-6 py-16 text-center">
          <div class="max-w-sm">
            <UIcon
              name="i-lucide-map"
              class="size-7 text-dimmed"
            />
            <p class="mt-3 text-sm font-medium text-toned">
              Todavía no hay guía para esta PR
            </p>
            <p class="mt-1 text-xs text-muted text-balance">
              La generación con OpenCode se conecta en la fase 2. Aquí verás las paradas, extractos, notas y preguntas.
            </p>
          </div>
        </div>
      </template>

      <template #files>
        <div class="grid place-items-center h-full px-6 py-16 text-center">
          <div class="max-w-sm">
            <UIcon
              name="i-lucide-files"
              class="size-7 text-dimmed"
            />
            <p class="mt-3 text-sm font-medium text-toned">
              Aún no hay archivos cargados
            </p>
            <p class="mt-1 text-xs text-muted text-balance">
              El árbol de archivos, el diff renderizado y los hilos existentes llegan en la fase 1.
            </p>
          </div>
        </div>
      </template>

      <template #conversation>
        <div class="grid place-items-center h-full px-6 py-16 text-center">
          <div class="max-w-sm">
            <UIcon
              name="i-lucide-messages-square"
              class="size-7 text-dimmed"
            />
            <p class="mt-3 text-sm font-medium text-toned">
              Aún no hay conversación cargada
            </p>
            <p class="mt-1 text-xs text-muted text-balance">
              Los hilos de review, checks y commits de la PR aparecerán aquí en la fase 1.
            </p>
          </div>
        </div>
      </template>
    </UTabs>
  </div>
</template>
