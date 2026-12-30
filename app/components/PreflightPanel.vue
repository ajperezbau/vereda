<script setup lang="ts">
import type { CheckStatus } from '#shared/schema'

const preflight = usePreflightStore()

onMounted(() => {
  if (!preflight.result && !preflight.pending) preflight.refresh()
})

function iconFor(status: CheckStatus): string {
  if (status === 'ok') return 'i-lucide-circle-check'
  if (status === 'warn') return 'i-lucide-triangle-alert'
  return 'i-lucide-circle-x'
}

function toneFor(status: CheckStatus): string {
  if (status === 'ok') return 'text-success'
  if (status === 'warn') return 'text-warning'
  return 'text-error'
}
</script>

<template>
  <section class="rounded-xl border border-default bg-elevated/40">
    <header class="flex items-start justify-between gap-4 border-b border-default px-5 py-4">
      <div>
        <h2 class="text-sm font-semibold text-highlighted">
          Entorno
        </h2>
        <p class="mt-0.5 text-xs text-muted">
          Node, git, gh y OpenCode en tu máquina.
        </p>
      </div>
      <UButton
        icon="i-lucide-refresh-cw"
        color="neutral"
        variant="ghost"
        size="xs"
        label="Comprobar"
        :loading="preflight.pending"
        @click="preflight.refresh()"
      />
    </header>

    <div
      v-if="preflight.error"
      class="px-5 py-4 text-sm text-error"
    >
      {{ preflight.error }}
    </div>

    <ul
      v-else-if="!preflight.result"
      class="divide-y divide-default"
    >
      <li
        v-for="i in 4"
        :key="i"
        class="flex items-center gap-3 px-5 py-3.5"
      >
        <span class="size-4 rounded-full bg-elevated animate-pulse" />
        <span class="h-3.5 w-40 rounded bg-elevated animate-pulse" />
      </li>
    </ul>

    <ul
      v-else
      class="divide-y divide-default"
    >
      <li
        v-for="check in preflight.checks"
        :key="check.id"
        class="flex gap-3 px-5 py-3.5"
      >
        <UIcon
          :name="iconFor(check.status)"
          class="mt-0.5 size-4 shrink-0"
          :class="toneFor(check.status)"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-baseline gap-x-2">
            <span class="text-sm font-medium text-highlighted">{{ check.label }}</span>
            <span
              v-if="check.version"
              class="font-mono text-xs text-dimmed"
            >{{ check.version }}</span>
          </div>
          <p
            v-if="check.detail"
            class="mt-0.5 text-xs text-muted"
          >
            {{ check.detail }}
          </p>
          <p
            v-if="check.help && check.status !== 'ok'"
            class="mt-1.5 flex items-start gap-1.5 text-xs text-toned"
          >
            <UIcon
              name="i-lucide-arrow-right"
              class="mt-0.5 size-3 shrink-0"
            />
            <span>{{ check.help }}</span>
          </p>
        </div>
      </li>
    </ul>
  </section>
</template>
