<script setup lang="ts">
import type { PrDetail } from '#shared/schema'

const props = defineProps<{ detail: PrDetail }>()
const emit = defineEmits<{ 'open-file': [path: string] }>()

const store = useGuideStore()
const progressEl = ref<HTMLElement | null>(null)

watch(
  () => [props.detail.pr.repo, props.detail.pr.number, props.detail.headSha] as const,
  ([repo, number, headSha]) => {
    if (repo && number && headSha) {
      void store.load(repo, number, headSha)
    }
  },
  { immediate: true }
)

watch(() => store.progressLog.length, () => {
  nextTick(() => {
    if (progressEl.value) progressEl.value.scrollTop = progressEl.value.scrollHeight
  })
})
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- Aviso de guía desactualizada -->
    <div
      v-if="store.guide && store.stale"
      class="flex flex-wrap items-center gap-3 border-b border-warning/30 bg-warning/10 px-6 py-2.5 text-xs text-toned"
    >
      <UIcon
        name="i-lucide-triangle-alert"
        class="size-4 shrink-0 text-warning"
      />
      <span class="min-w-0 flex-1">
        La PR cambió desde que se generó esta guía (head <code class="font-mono">{{ shortSha(store.guide.headSha) }}</code> → <code class="font-mono">{{ shortSha(detail.headSha) }}</code>). Regénerala para actualizarla.
      </span>
      <UButton
        size="xs"
        color="neutral"
        variant="subtle"
        icon="i-lucide-refresh-cw"
        label="Regenerar guía"
        :loading="store.generating"
        @click="store.generate()"
      />
    </div>

    <!-- Error al regenerar teniendo una guía anterior -->
    <div
      v-if="store.guide && !store.generating && store.generateError"
      class="flex flex-wrap items-center gap-3 border-b border-error/30 bg-error/10 px-6 py-2.5 text-xs text-toned"
    >
      <UIcon
        name="i-lucide-triangle-alert"
        class="size-4 shrink-0 text-error"
      />
      <span class="min-w-0 flex-1">
        No se pudo regenerar la guía: {{ store.generateError.message }}
        <template v-if="helpForErrorCode(store.generateError.code)">
          {{ helpForErrorCode(store.generateError.code) }}
        </template>
      </span>
      <UButton
        size="xs"
        color="neutral"
        variant="subtle"
        icon="i-lucide-refresh-cw"
        label="Reintentar"
        @click="store.generate()"
      />
    </div>

    <!-- Generando -->
    <div
      v-if="store.generating"
      class="grid flex-1 place-items-center overflow-y-auto p-6"
      aria-live="polite"
    >
      <div class="w-full max-w-lg rounded-xl border border-default bg-elevated/40 p-6">
        <div class="flex items-center gap-3">
          <UIcon
            name="i-lucide-loader-circle"
            class="size-5 shrink-0 animate-spin text-primary"
          />
          <div class="min-w-0">
            <p class="text-sm font-semibold text-highlighted">
              Generando guía con OpenCode
            </p>
            <p class="mt-0.5 text-xs text-muted">
              {{ store.phase || 'Preparando…' }}
            </p>
          </div>
          <UButton
            class="ms-auto"
            size="xs"
            color="neutral"
            variant="subtle"
            label="Cancelar"
            @click="store.cancel()"
          />
        </div>

        <div
          v-if="store.progressLog.length"
          ref="progressEl"
          class="mt-4 max-h-48 space-y-1 overflow-y-auto rounded-lg border border-default bg-default/40 p-3"
        >
          <p
            v-for="(line, i) in store.progressLog"
            :key="i"
            class="font-mono text-[11px] leading-relaxed text-muted"
          >
            {{ line }}
          </p>
        </div>

        <p class="mt-4 text-[11px] text-dimmed">
          Solo lectura: sin edición, shell ni red. El worktree temporal se borra al terminar.
        </p>
      </div>
    </div>

    <!-- Error sin guía -->
    <div
      v-else-if="!store.guide && store.generateError"
      class="grid flex-1 place-items-center overflow-y-auto p-6"
    >
      <div class="w-full max-w-lg">
        <ErrorState
          title="No se pudo generar la guía"
          :message="store.generateError.message"
          :code="store.generateError.code"
          @retry="store.generate()"
        />
        <div
          v-if="store.progressLog.length"
          ref="progressEl"
          class="mt-5 max-h-40 overflow-y-auto rounded-lg border border-default bg-elevated/30 p-3"
        >
          <p
            v-for="(line, i) in store.progressLog"
            :key="i"
            class="font-mono text-[11px] leading-relaxed text-muted"
          >
            {{ line }}
          </p>
        </div>
      </div>
    </div>

    <!-- Sin guía todavía -->
    <div
      v-else-if="!store.guide"
      class="grid flex-1 place-items-center overflow-y-auto p-6"
    >
      <div class="max-w-md text-center">
        <div class="mx-auto grid size-11 place-items-center rounded-xl bg-elevated ring-1 ring-default">
          <UIcon
            name="i-lucide-map"
            class="size-5 text-muted"
          />
        </div>
        <h2 class="mt-3 text-base font-semibold text-highlighted">
          Sin guía todavía
        </h2>
        <p class="mt-1.5 text-sm leading-relaxed text-muted">
          Genera una guía con OpenCode para recorrer los cambios de esta PR en orden:
          paradas, extractos del diff, notas y preguntas para tu review.
        </p>
        <UButton
          class="mt-4"
          icon="i-lucide-sparkles"
          label="Escribir guía"
          color="primary"
          variant="solid"
          size="sm"
          :loading="store.loading"
          @click="store.generate()"
        />
        <p class="mt-3 text-[11px] text-dimmed">
          OpenCode en modo solo lectura · worktree temporal · puede tardar un par de minutos
        </p>
      </div>
    </div>

    <!-- Tour -->
    <GuideTour
      v-else
      :guide="store.guide"
      :files="detail.diff.files"
      :index="store.stopIndex"
      :seen="store.seen"
      :repo="detail.pr.repo"
      :head-sha="detail.headSha"
      :pr-number="detail.pr.number"
      @navigate="store.setStop"
      @open-file="emit('open-file', $event)"
    />
  </div>
</template>
