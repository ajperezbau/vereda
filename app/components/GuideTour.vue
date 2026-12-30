<script setup lang="ts">
import type { DiffFile, Guide } from '#shared/schema'
import { extractExcerptLines } from '#shared/diff'

const props = defineProps<{
  guide: Guide
  files: DiffFile[]
  index: number
  seen: string[]
}>()

const emit = defineEmits<{
  'navigate': [index: number]
  'open-file': [path: string]
}>()

const contentEl = ref<HTMLElement | null>(null)

const stop = computed(() => props.guide.stops[props.index] ?? props.guide.stops[0]!)
const seenSet = computed(() => new Set(props.seen))
const visitedCount = computed(() => props.guide.stops.filter(item => seenSet.value.has(item.id)).length)
const progressPct = computed(() => Math.round((visitedCount.value / Math.max(1, props.guide.stops.length)) * 100))
const fileIndex = computed(() => new Map(props.files.map(file => [file.path, file])))

const excerpts = computed(() => {
  const current = stop.value
  if (!current) return []
  return current.excerpts
    .map((excerpt) => {
      const file = fileIndex.value.get(excerpt.path)
      const lines = file
        ? extractExcerptLines(file, { side: excerpt.side, start: excerpt.start, end: excerpt.end })
        : []
      return { excerpt, lines }
    })
    .filter(item => item.lines.length > 0)
})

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

function onKeydown(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (isEditableTarget(event.target)) return
  if (document.querySelector('[role="dialog"]')) return

  const key = event.key
  if (key === 'ArrowRight' || key === 'j' || key === 'J') {
    if (props.index < props.guide.stops.length - 1) {
      event.preventDefault()
      emit('navigate', props.index + 1)
    }
  } else if (key === 'ArrowLeft' || key === 'k' || key === 'K') {
    if (props.index > 0) {
      event.preventDefault()
      emit('navigate', props.index - 1)
    }
  }
}

watch(() => props.index, () => {
  contentEl.value?.scrollTo({ top: 0 })
})

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="flex h-full min-h-0">
    <nav
      class="hidden w-64 shrink-0 flex-col border-r border-default bg-elevated/20 lg:flex"
      aria-label="Paradas de la guía"
    >
      <div class="border-b border-default px-4 py-3">
        <p class="text-xs font-semibold tracking-wider text-dimmed uppercase">
          Guía
        </p>
        <p class="mt-1 line-clamp-2 text-xs font-medium text-toned">
          {{ guide.title ?? 'Tour de la PR' }}
        </p>
        <p
          v-if="guide.summary"
          class="mt-1 line-clamp-3 text-[11px] leading-snug text-muted"
        >
          {{ guide.summary }}
        </p>
        <p class="mt-2.5 text-[11px] text-muted">
          {{ visitedCount }} de {{ guide.stops.length }} paradas visitadas
        </p>
        <div class="mt-1.5 h-1 overflow-hidden rounded-full bg-accented">
          <div
            class="h-full rounded-full bg-primary transition-all"
            :style="{ width: `${progressPct}%` }"
          />
        </div>
      </div>

      <ol class="flex-1 overflow-y-auto p-2">
        <li
          v-for="(item, i) in guide.stops"
          :key="item.id"
        >
          <button
            type="button"
            class="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors"
            :class="i === index ? 'bg-primary/10 text-highlighted' : 'text-muted hover:bg-elevated'"
            :aria-current="i === index ? 'step' : undefined"
            @click="emit('navigate', i)"
          >
            <span
              class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold"
              :class="i === index
                ? 'bg-primary text-inverted'
                : seenSet.has(item.id) ? 'bg-success/15 text-success' : 'bg-accented text-toned'"
            >
              <UIcon
                v-if="seenSet.has(item.id) && i !== index"
                name="i-lucide-check"
                class="size-3"
              />
              <template v-else>
                {{ i + 1 }}
              </template>
            </span>
            <span class="line-clamp-2 leading-snug font-medium">{{ item.title }}</span>
          </button>
        </li>
      </ol>
    </nav>

    <div
      ref="contentEl"
      class="min-w-0 flex-1 overflow-y-auto"
    >
      <div class="mx-auto max-w-4xl px-6 py-6">
        <header>
          <p class="text-xs font-medium text-dimmed">
            Parada {{ index + 1 }} de {{ guide.stops.length }}
          </p>
          <h2 class="mt-1 text-xl font-semibold tracking-tight text-highlighted">
            {{ stop.title }}
          </h2>
          <p
            v-if="stop.summary"
            class="mt-2 text-sm leading-relaxed text-toned"
          >
            {{ stop.summary }}
          </p>

          <div
            v-if="stop.attention"
            class="mt-4 flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5"
          >
            <UIcon
              name="i-lucide-triangle-alert"
              class="mt-0.5 size-4 shrink-0 text-warning"
            />
            <div class="min-w-0">
              <p class="text-sm font-medium text-highlighted">
                Requiere atención
              </p>
              <p class="mt-0.5 text-sm leading-relaxed text-toned">
                {{ stop.attention }}
              </p>
            </div>
          </div>
        </header>

        <section
          v-if="excerpts.length"
          class="mt-6 space-y-5"
          aria-label="Extractos de código"
        >
          <article
            v-for="(item, i) in excerpts"
            :key="i"
            class="overflow-hidden rounded-xl border border-default"
          >
            <header class="flex flex-wrap items-center gap-2 border-b border-default bg-elevated/40 px-4 py-2">
              <UIcon
                name="i-lucide-code-xml"
                class="size-3.5 shrink-0 text-muted"
              />
              <span class="min-w-0 truncate font-mono text-xs font-medium text-highlighted">{{ item.excerpt.path }}</span>
              <span class="shrink-0 font-mono text-[11px] text-dimmed">
                {{ item.excerpt.side === 'old' ? 'old' : 'new' }} {{ item.excerpt.start }}–{{ item.excerpt.end }}
              </span>
              <UButton
                icon="i-lucide-external-link"
                label="Abrir archivo"
                size="xs"
                color="neutral"
                variant="ghost"
                class="ms-auto"
                @click="emit('open-file', item.excerpt.path)"
              />
            </header>

            <p
              v-if="item.excerpt.caption"
              class="border-b border-default px-4 py-2 text-xs text-muted"
            >
              {{ item.excerpt.caption }}
            </p>

            <div class="overflow-x-auto font-mono text-[12.5px] leading-5">
              <div
                v-for="(line, li) in item.lines"
                :key="li"
                class="grid min-w-max grid-cols-[3.25rem_3.25rem_1.5rem_minmax(0,1fr)]"
                :class="lineRowClass(line.type)"
              >
                <span class="border-r border-default px-2 text-right text-dimmed select-none">{{ line.oldLine ?? '' }}</span>
                <span class="border-r border-default px-2 text-right text-dimmed select-none">{{ line.newLine ?? '' }}</span>
                <span
                  class="text-center select-none"
                  :class="signClass(line.type)"
                >{{ signFor(line.type) }}</span>
                <pre class="m-0 px-3 whitespace-pre text-default">{{ line.content || ' ' }}</pre>
              </div>
            </div>
          </article>
        </section>

        <section
          v-if="stop.notes.length"
          class="mt-6"
        >
          <h3 class="text-xs font-semibold tracking-wider text-dimmed uppercase">
            Notas
          </h3>
          <ul class="mt-2.5 space-y-2">
            <li
              v-for="(note, i) in stop.notes"
              :key="i"
              class="flex gap-3 rounded-lg border border-default bg-elevated/30 px-3.5 py-2.5"
            >
              <UIcon
                name="i-lucide-sticky-note"
                class="mt-0.5 size-4 shrink-0 text-primary"
              />
              <div class="min-w-0">
                <p
                  v-if="note.path"
                  class="mb-1 font-mono text-[11px] text-dimmed"
                >
                  {{ note.path }}<template v-if="note.line">
                    :{{ note.line }}
                  </template>
                </p>
                <p class="text-sm leading-relaxed whitespace-pre-wrap text-toned">
                  {{ note.body }}
                </p>
              </div>
            </li>
          </ul>
        </section>

        <section
          v-if="stop.files.length"
          class="mt-6"
        >
          <h3 class="text-xs font-semibold tracking-wider text-dimmed uppercase">
            También en esta parada
          </h3>
          <div class="mt-2.5 flex flex-wrap gap-1.5">
            <button
              v-for="path in stop.files"
              :key="path"
              type="button"
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-default bg-elevated/40 px-2.5 py-1.5 font-mono text-xs text-toned transition-colors hover:bg-elevated"
              @click="emit('open-file', path)"
            >
              <UIcon
                name="i-lucide-file-code"
                class="size-3.5 text-muted"
              />
              {{ path }}
            </button>
          </div>
        </section>

        <section
          v-if="stop.questions.length"
          class="mt-6"
        >
          <h3 class="text-xs font-semibold tracking-wider text-dimmed uppercase">
            Preguntas para la review
          </h3>
          <ul class="mt-2.5 space-y-2">
            <li
              v-for="(question, i) in stop.questions"
              :key="i"
              class="flex gap-2.5 text-sm leading-relaxed text-toned"
            >
              <UIcon
                name="i-lucide-circle-help"
                class="mt-0.5 size-4 shrink-0 text-info"
              />
              <span>{{ question }}</span>
            </li>
          </ul>
        </section>

        <footer class="mt-8 flex items-center justify-between gap-3 border-t border-default pt-4">
          <UButton
            icon="i-lucide-arrow-left"
            label="Anterior"
            color="neutral"
            variant="subtle"
            size="sm"
            :disabled="index === 0"
            @click="emit('navigate', index - 1)"
          />
          <span class="hidden items-center gap-1.5 text-[11px] text-dimmed sm:flex">
            <UKbd value="←" />
            <UKbd value="K" />
            <span class="me-2">anterior</span>
            <UKbd value="→" />
            <UKbd value="J" />
            <span>siguiente</span>
          </span>
          <UButton
            trailing-icon="i-lucide-arrow-right"
            label="Siguiente"
            color="primary"
            variant="subtle"
            size="sm"
            :disabled="index >= guide.stops.length - 1"
            @click="emit('navigate', index + 1)"
          />
        </footer>
      </div>
    </div>
  </div>
</template>
