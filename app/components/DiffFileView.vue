<script setup lang="ts">
import type { DiffFile, DiffFileStatus, DiffLine, DiffHunk, ReviewThread } from '#shared/schema'

const props = defineProps<{
  file: DiffFile
  threads: ReviewThread[]
}>()

interface RenderedRow {
  line: DiffLine
  threads: ReviewThread[]
}

interface RenderedHunk {
  hunk: DiffHunk
  rows: RenderedRow[]
}

function threadAnchorNumber(thread: ReviewThread): number | undefined {
  return thread.line ?? thread.originalLine ?? undefined
}

function matchesLine(thread: ReviewThread, line: DiffLine): boolean {
  const anchor = threadAnchorNumber(thread)
  if (anchor === undefined) return false
  if (thread.side === 'LEFT') return line.oldLine === anchor
  if (thread.side === 'RIGHT') return line.newLine === anchor
  return line.newLine === anchor || line.oldLine === anchor
}

const rendered = computed(() => {
  const fileThreads = props.threads.filter(thread => thread.path === props.file.path)
  const attached = new Set<string>()
  const hunks: RenderedHunk[] = []

  for (const hunk of props.file.hunks) {
    const rows: RenderedRow[] = hunk.lines.map((line) => {
      const matched = fileThreads.filter(thread => !attached.has(thread.id) && matchesLine(thread, line))
      for (const thread of matched) attached.add(thread.id)
      return { line, threads: matched }
    })
    hunks.push({ hunk, rows })
  }

  const orphan = fileThreads.filter(thread => !attached.has(thread.id))
  return { hunks, orphan }
})

const STATUS_META: Record<DiffFileStatus, { label: string, color: 'success' | 'error' | 'primary' | 'warning' }> = {
  added: { label: 'Añadido', color: 'success' },
  deleted: { label: 'Eliminado', color: 'error' },
  renamed: { label: 'Renombrado', color: 'primary' },
  copied: { label: 'Copiado', color: 'primary' },
  modified: { label: 'Modificado', color: 'warning' }
}

function lineRowClass(type: DiffLine['type']): string {
  if (type === 'add') return 'bg-success/10'
  if (type === 'del') return 'bg-error/10'
  return ''
}

function signFor(type: DiffLine['type']): string {
  if (type === 'add') return '+'
  if (type === 'del') return '−'
  return ' '
}

function signClass(type: DiffLine['type']): string {
  if (type === 'add') return 'text-success'
  if (type === 'del') return 'text-error'
  return 'text-dimmed'
}
</script>

<template>
  <div class="overflow-hidden rounded-xl border border-default">
    <header class="flex flex-wrap items-center gap-2 border-b border-default bg-elevated/40 px-4 py-2.5">
      <UIcon
        name="i-lucide-file-code"
        class="size-3.5 shrink-0 text-muted"
      />
      <span class="min-w-0 truncate font-mono text-xs font-medium text-highlighted">{{ file.path }}</span>
      <span
        v-if="file.status === 'renamed' && file.oldPath"
        class="min-w-0 truncate font-mono text-xs text-dimmed"
      >← {{ file.oldPath }}</span>
      <UBadge
        :label="STATUS_META[file.status].label"
        :color="STATUS_META[file.status].color"
        variant="subtle"
        size="xs"
      />
      <UBadge
        v-if="file.binary"
        label="Binario"
        color="neutral"
        variant="subtle"
        size="xs"
      />
      <span class="ms-auto shrink-0 font-mono text-xs">
        <span class="text-success">+{{ file.additions }}</span>
        <span class="text-error"> −{{ file.deletions }}</span>
      </span>
    </header>

    <div
      v-if="file.binary"
      class="px-4 py-6 text-sm text-muted"
    >
      Archivo binario: no hay diff de texto para mostrar.
    </div>

    <div
      v-else-if="file.hunks.length === 0"
      class="px-4 py-6 text-sm text-muted"
    >
      <template v-if="file.status === 'renamed' || file.status === 'copied'">
        Sin cambios de contenido (solo {{ file.status === 'renamed' ? 'renombrado' : 'copiado' }}).
      </template>
      <template v-else>
        Sin cambios de contenido{{ file.oldMode && file.newMode && file.oldMode !== file.newMode ? ' (solo permisos)' : '' }}.
      </template>
    </div>

    <div
      v-else
      class="overflow-x-auto font-mono text-[12.5px] leading-5"
    >
      <template
        v-for="(rh, hunkIndex) in rendered.hunks"
        :key="hunkIndex"
      >
        <div class="border-y border-default bg-elevated px-3 py-1 text-xs text-muted">
          {{ rh.hunk.header }}
        </div>

        <template
          v-for="(row, rowIndex) in rh.rows"
          :key="rowIndex"
        >
          <div
            class="grid min-w-max grid-cols-[3.25rem_3.25rem_1.5rem_minmax(0,1fr)]"
            :class="lineRowClass(row.line.type)"
            :data-line-type="row.line.type"
          >
            <span class="border-r border-default px-2 text-right text-dimmed select-none">{{ row.line.oldLine ?? '' }}</span>
            <span class="border-r border-default px-2 text-right text-dimmed select-none">{{ row.line.newLine ?? '' }}</span>
            <span
              class="text-center select-none"
              :class="signClass(row.line.type)"
            >{{ signFor(row.line.type) }}</span>
            <pre class="m-0 px-3 whitespace-pre text-default">{{ row.line.content || ' ' }}</pre>
          </div>

          <div
            v-for="thread in row.threads"
            :key="thread.id"
            class="border-b border-default bg-elevated/20 px-4 py-2 font-sans"
          >
            <ReviewThreadCard :thread="thread" />
          </div>
        </template>
      </template>

      <div
        v-if="rendered.orphan.length"
        class="border-t border-default px-4 py-3 font-sans"
      >
        <p class="mb-2 text-xs text-dimmed">
          Hilos sin línea visible en el diff actual
        </p>
        <div class="space-y-2">
          <ReviewThreadCard
            v-for="thread in rendered.orphan"
            :key="thread.id"
            :thread="thread"
          />
        </div>
      </div>
    </div>
  </div>
</template>
