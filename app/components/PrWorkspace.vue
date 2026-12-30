<script setup lang="ts">
import type { PrDetail } from '#shared/schema'

const props = defineProps<{ detail: PrDetail }>()

type TabValue = 'guide' | 'files' | 'conversation'
const activeTab = ref<TabValue>('files')
const selectedPath = ref<string | null>(null)

const pr = computed(() => props.detail.pr)
const files = computed(() => props.detail.diff.files)
const selectedFile = computed(() => files.value.find(file => file.path === selectedPath.value) ?? null)
const authorName = computed(() => pr.value.author.name ?? pr.value.author.login)

watch(files, (list) => {
  if (!list.some(file => file.path === selectedPath.value)) {
    selectedPath.value = list[0]?.path ?? null
  }
}, { immediate: true })

const tabs = [
  { label: 'Guía', icon: 'i-lucide-map', value: 'guide', slot: 'guide' },
  { label: 'Archivos', icon: 'i-lucide-files', value: 'files', slot: 'files' },
  { label: 'Conversación', icon: 'i-lucide-messages-square', value: 'conversation', slot: 'conversation' }
]

const stateLabel = computed(() => {
  const state = pr.value.state.toUpperCase()
  if (state === 'MERGED') return 'Mergeada'
  if (state === 'CLOSED') return 'Cerrada'
  return 'Abierta'
})

const stateColor = computed(() => {
  const state = pr.value.state.toUpperCase()
  if (state === 'MERGED') return 'primary'
  if (state === 'CLOSED') return 'error'
  return 'success'
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <header class="border-b border-default px-6 py-4">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2 text-xs text-dimmed">
            <UIcon
              name="i-lucide-git-pull-request"
              class="size-3.5"
            />
            <span class="truncate">{{ pr.repo }}</span>
            <span class="text-muted">#{{ pr.number }}</span>
            <UBadge
              :label="stateLabel"
              :color="stateColor"
              variant="subtle"
              size="xs"
            />
            <UBadge
              v-if="pr.isDraft"
              label="Borrador"
              color="neutral"
              variant="subtle"
              size="xs"
            />
            <span class="text-dimmed">·</span>
            <span>{{ formatRelativeTime(pr.updatedAt) }}</span>
          </div>

          <h1 class="mt-1 truncate text-lg font-semibold text-highlighted">
            {{ pr.title }}
          </h1>

          <div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted">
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
              <span class="font-sans">{{ pr.changedFiles }} {{ pr.changedFiles === 1 ? 'archivo' : 'archivos' }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <UIcon
                name="i-lucide-git-commit-horizontal"
                class="size-3.5"
              />
              {{ detail.commits.length }} {{ detail.commits.length === 1 ? 'commit' : 'commits' }}
            </span>
            <ChecksBadge :checks="detail.checks" />
          </div>
        </div>

        <UButton
          v-if="pr.url"
          :to="pr.url"
          target="_blank"
          rel="noopener noreferrer"
          icon="i-lucide-external-link"
          label="En GitHub"
          color="neutral"
          variant="subtle"
          size="xs"
          class="shrink-0"
        />
      </div>
    </header>

    <UTabs
      v-model="activeTab"
      :items="tabs"
      variant="link"
      class="flex min-h-0 flex-1 flex-col"
      :ui="{
        list: 'px-6 border-b border-default',
        content: 'min-h-0 flex-1 overflow-hidden'
      }"
    >
      <template #guide>
        <div class="grid h-full place-items-center overflow-y-auto px-6 py-16 text-center">
          <div class="max-w-sm">
            <UIcon
              name="i-lucide-map"
              class="size-7 text-dimmed"
            />
            <p class="mt-3 text-sm font-medium text-toned">
              Todavía no hay guía para esta PR
            </p>
            <p class="mt-1 text-xs text-balance text-muted">
              La generación con OpenCode llega en la fase 2. Aquí verás las paradas, extractos, notas y preguntas.
            </p>
          </div>
        </div>
      </template>

      <template #files>
        <div
          v-if="files.length === 0"
          class="grid h-full place-items-center px-6 py-16 text-center"
        >
          <div class="max-w-sm">
            <UIcon
              name="i-lucide-files"
              class="size-7 text-dimmed"
            />
            <p class="mt-3 text-sm font-medium text-toned">
              Esta PR no tiene cambios
            </p>
            <p class="mt-1 text-xs text-muted">
              El diff contra el merge-base está vacío.
            </p>
          </div>
        </div>

        <div
          v-else
          class="flex h-full min-h-0"
        >
          <div class="hidden w-72 shrink-0 overflow-hidden border-r border-default bg-elevated/20 md:flex md:flex-col">
            <FileTree
              :files="files"
              :threads="detail.threads"
              :selected="selectedPath"
              @select="selectedPath = $event"
            />
          </div>

          <div class="min-w-0 flex-1 overflow-y-auto p-4">
            <DiffFileView
              v-if="selectedFile"
              :key="selectedFile.path"
              :file="selectedFile"
              :threads="detail.threads"
            />
          </div>
        </div>
      </template>

      <template #conversation>
        <div class="h-full overflow-y-auto px-6 py-5">
          <div class="mx-auto max-w-3xl space-y-7">
            <section>
              <h2 class="text-sm font-semibold text-highlighted">
                Descripción
              </h2>
              <p
                v-if="pr.body"
                class="mt-2 text-sm leading-relaxed whitespace-pre-wrap text-toned"
              >
                {{ pr.body }}
              </p>
              <p
                v-else
                class="mt-2 text-sm text-muted"
              >
                La PR no tiene descripción.
              </p>
            </section>

            <section>
              <h2 class="text-sm font-semibold text-highlighted">
                Hilos de review <span class="font-normal text-dimmed">({{ detail.threads.length }})</span>
              </h2>
              <div
                v-if="detail.threads.length"
                class="mt-3 space-y-2"
              >
                <ReviewThreadCard
                  v-for="thread in detail.threads"
                  :key="thread.id"
                  :thread="thread"
                />
              </div>
              <p
                v-else
                class="mt-2 text-sm text-muted"
              >
                No hay comentarios en esta PR.
              </p>
            </section>
          </div>
        </div>
      </template>
    </UTabs>
  </div>
</template>
