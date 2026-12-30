<script setup lang="ts">
import type { DiffFile, TestRef } from '#shared/schema'
import { extractExcerptLines } from '#shared/diff'
import { extractTestName } from '#shared/test-heuristics'

const props = withDefaults(defineProps<{
  tests: TestRef[]
  files: DiffFile[]
  repo?: string
  headSha?: string
  prNumber?: number
}>(), {
  repo: '',
  headSha: '',
  prNumber: 0
})

const emit = defineEmits<{ 'open-file': [path: string] }>()

const SOURCE_META: Record<NonNullable<TestRef['source']>, string> = {
  'agent': 'Agente',
  'import': 'Imports',
  'naming': 'Convención',
  'same-package': 'Carpeta/paquete'
}

const fileIndex = computed(() => new Map(props.files.map(file => [file.path, file])))

function githubHref(test: TestRef): string | undefined {
  if (!props.repo) return undefined
  if (test.side === 'old') {
    return props.prNumber ? `https://github.com/${props.repo}/pull/${props.prNumber}/files` : undefined
  }
  if (!props.headSha) return undefined
  return `https://github.com/${props.repo}/blob/${props.headSha}/${test.path}#L${test.start}`
}

const resolved = computed(() => props.tests.map((test, index) => {
  const file = fileIndex.value.get(test.path)
  const lines = file
    ? extractExcerptLines(file, { side: test.side, start: test.start, end: test.end })
    : []
  return {
    test,
    lines,
    name: extractTestName(lines, test.path),
    href: githubHref(test),
    key: `${test.path}|${test.side}|${test.start}|${test.end}|${index}`
  }
}).filter(item => item.lines.length > 0))

function lineRowClass(type: 'context' | 'add' | 'del'): string {
  if (type === 'add') return 'bg-success/10'
  if (type === 'del') return 'bg-error/10'
  return ''
}

function signFor(type: 'context' | 'add' | 'del'): string {
  if (type === 'add') return '+'
  if (type === 'del') return '−'
  return ' '
}

function signClass(type: 'context' | 'add' | 'del'): string {
  if (type === 'add') return 'text-success'
  if (type === 'del') return 'text-error'
  return 'text-dimmed'
}
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <article
      v-for="item in resolved"
      :key="item.key"
      class="overflow-hidden rounded-xl border border-default bg-elevated/20"
    >
      <header class="border-b border-default px-3 py-2">
        <div class="flex items-center gap-2">
          <UIcon
            name="i-lucide-flask-conical"
            class="size-3.5 shrink-0 text-muted"
          />
          <span
            class="min-w-0 flex-1 truncate font-mono text-[11px] text-muted"
            :title="item.test.path"
          >{{ item.test.path }}</span>
          <a
            v-if="item.href"
            :href="item.href"
            target="_blank"
            rel="noopener noreferrer"
            class="grid size-5 shrink-0 place-items-center rounded text-muted hover:bg-accented hover:text-highlighted"
            aria-label="Abrir test en GitHub"
          >
            <UIcon
              name="i-lucide-external-link"
              class="size-3"
            />
          </a>
          <UButton
            icon="i-lucide-folder-open"
            label="Abrir"
            color="neutral"
            variant="ghost"
            size="xs"
            :aria-label="`Abrir ${item.test.path} en Archivos`"
            @click="emit('open-file', item.test.path)"
          />
        </div>

        <div
          v-if="item.name || item.test.source"
          class="mt-1.5 flex flex-wrap items-center gap-1.5"
        >
          <span
            v-if="item.name"
            class="min-w-0 truncate text-xs font-medium text-highlighted"
          >{{ item.name }}</span>
          <UBadge
            v-if="item.test.source"
            :label="SOURCE_META[item.test.source]"
            color="neutral"
            variant="subtle"
            size="xs"
          />
        </div>

        <p
          v-if="item.test.caption"
          class="mt-1 text-[11px] leading-snug text-muted"
        >
          {{ item.test.caption }}
        </p>
      </header>

      <div class="overflow-x-auto font-mono text-[11.5px] leading-5">
        <div
          v-for="(line, li) in item.lines"
          :key="li"
          class="grid min-w-max grid-cols-[2.5rem_2.5rem_1.25rem_minmax(0,1fr)]"
          :class="lineRowClass(line.type)"
        >
          <span class="border-r border-default px-1.5 text-right text-dimmed select-none">{{ line.oldLine ?? '' }}</span>
          <span class="border-r border-default px-1.5 text-right text-dimmed select-none">{{ line.newLine ?? '' }}</span>
          <span
            class="text-center select-none"
            :class="signClass(line.type)"
          >{{ signFor(line.type) }}</span>
          <pre class="m-0 px-2.5 whitespace-pre text-default">{{ line.content || ' ' }}</pre>
        </div>
      </div>
    </article>
  </div>
</template>
