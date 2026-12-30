<script setup lang="ts">
import type { DiffFile, DiffFileStatus, ReviewThread } from '#shared/schema'

const props = defineProps<{
  files: DiffFile[]
  threads: ReviewThread[]
  selected: string | null
}>()

const emit = defineEmits<{ select: [path: string] }>()

const expanded = ref<Set<string>>(new Set())
const tree = computed(() => buildFileTree(props.files))

watch(tree, (value) => {
  expanded.value = new Set(allDirectoryPaths(value))
}, { immediate: true })

const rows = computed(() => flattenFileTree(tree.value, expanded.value))

const totals = computed(() => ({
  additions: props.files.reduce((sum, file) => sum + file.additions, 0),
  deletions: props.files.reduce((sum, file) => sum + file.deletions, 0)
}))

const threadCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const thread of props.threads) {
    counts[thread.path] = (counts[thread.path] ?? 0) + 1
  }
  return counts
})

const STATUS_META: Record<DiffFileStatus, { letter: string, tone: string }> = {
  added: { letter: 'A', tone: 'text-success' },
  deleted: { letter: 'D', tone: 'text-error' },
  renamed: { letter: 'R', tone: 'text-primary' },
  copied: { letter: 'C', tone: 'text-primary' },
  modified: { letter: 'M', tone: 'text-warning' }
}

function toggle(path: string) {
  const next = new Set(expanded.value)
  if (next.has(path)) next.delete(path)
  else next.add(path)
  expanded.value = next
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div class="flex items-center justify-between gap-2 border-b border-default px-3 py-2.5 text-xs">
      <span class="text-muted">{{ files.length }} {{ files.length === 1 ? 'archivo' : 'archivos' }}</span>
      <span class="font-mono">
        <span class="text-success">+{{ totals.additions }}</span>
        <span class="text-error"> −{{ totals.deletions }}</span>
      </span>
    </div>

    <ul class="flex-1 overflow-y-auto p-1.5">
      <li
        v-for="row in rows"
        :key="row.path"
      >
        <button
          v-if="row.type === 'dir'"
          type="button"
          class="flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1 pe-2 text-xs text-muted hover:bg-elevated"
          :style="{ paddingLeft: `${row.depth * 12 + 6}px` }"
          @click="toggle(row.path)"
        >
          <UIcon
            :name="expanded.has(row.path) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
            class="size-3.5 shrink-0 text-dimmed"
          />
          <UIcon
            name="i-lucide-folder"
            class="size-3.5 shrink-0"
          />
          <span class="truncate">{{ row.name }}</span>
        </button>

        <button
          v-else-if="row.file"
          type="button"
          class="flex w-full cursor-pointer items-center gap-1.5 rounded-md py-1.5 text-left text-xs transition-colors"
          :class="selected === row.path
            ? 'bg-primary/10 text-highlighted'
            : 'text-toned hover:bg-elevated'"
          :style="{ paddingLeft: `${row.depth * 12 + 8}px`, paddingRight: '8px' }"
          :title="row.path"
          :aria-current="selected === row.path ? 'true' : undefined"
          @click="emit('select', row.path)"
        >
          <span
            class="w-3.5 shrink-0 text-center font-mono text-[10px] font-semibold"
            :class="STATUS_META[row.file.status].tone"
          >{{ STATUS_META[row.file.status].letter }}</span>
          <span class="min-w-0 flex-1 truncate">{{ row.name }}</span>
          <span
            v-if="threadCounts[row.path]"
            class="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-muted"
            :title="`${threadCounts[row.path]} hilos de review`"
          >
            <UIcon
              name="i-lucide-message-square-text"
              class="size-3"
            />
            {{ threadCounts[row.path] }}
          </span>
          <span class="shrink-0 font-mono text-[10px] text-dimmed">
            <span class="text-success">+{{ row.file.additions }}</span>
            <span class="text-error"> −{{ row.file.deletions }}</span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
