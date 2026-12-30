<script setup lang="ts">
import type { CiCheck, CiCheckStatus } from '#shared/schema'

const props = defineProps<{ checks: CiCheck[] }>()

function iconFor(status: CiCheckStatus): string {
  if (status === 'success') return 'i-lucide-circle-check'
  if (status === 'failure') return 'i-lucide-circle-x'
  if (status === 'pending') return 'i-lucide-clock'
  return 'i-lucide-circle-minus'
}

function toneFor(status: CiCheckStatus): string {
  if (status === 'success') return 'text-success'
  if (status === 'failure') return 'text-error'
  if (status === 'pending') return 'text-warning'
  return 'text-dimmed'
}

const summary = computed(() => {
  const checks = props.checks
  const failures = checks.filter(c => c.status === 'failure').length
  const pending = checks.filter(c => c.status === 'pending').length
  const passed = checks.filter(c => c.status === 'success' || c.status === 'neutral' || c.status === 'skipped').length
  const total = checks.length

  if (failures > 0) {
    return {
      label: failures === 1 ? '1 check fallido' : `${failures} checks fallidos`,
      icon: 'i-lucide-circle-x',
      tone: 'text-error'
    }
  }
  if (pending > 0) {
    return {
      label: pending === 1 ? '1 check pendiente' : `${pending} checks pendientes`,
      icon: 'i-lucide-clock',
      tone: 'text-warning'
    }
  }
  return {
    label: `Checks ${passed}/${total}`,
    icon: 'i-lucide-circle-check',
    tone: 'text-success'
  }
})
</script>

<template>
  <UPopover v-if="checks.length">
    <button
      type="button"
      class="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-default px-2 py-1 text-xs text-toned transition-colors hover:bg-elevated"
    >
      <UIcon
        :name="summary.icon"
        class="size-3.5"
        :class="summary.tone"
      />
      <span>{{ summary.label }}</span>
      <UIcon
        name="i-lucide-chevron-down"
        class="size-3 text-dimmed"
      />
    </button>

    <template #content>
      <ul class="max-h-80 w-80 divide-y divide-default overflow-y-auto p-1">
        <li
          v-for="check in checks"
          :key="`${check.workflow ?? ''}:${check.name}`"
        >
          <component
            :is="check.url ? 'a' : 'div'"
            :href="check.url"
            :target="check.url ? '_blank' : undefined"
            :rel="check.url ? 'noopener noreferrer' : undefined"
            class="flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left"
            :class="check.url ? 'hover:bg-elevated' : ''"
          >
            <UIcon
              :name="iconFor(check.status)"
              class="mt-0.5 size-4 shrink-0"
              :class="toneFor(check.status)"
            />
            <div class="min-w-0 flex-1">
              <p class="truncate text-xs font-medium text-highlighted">
                {{ check.name }}
              </p>
              <p
                v-if="check.workflow"
                class="truncate text-[11px] text-dimmed"
              >
                {{ check.workflow }}
              </p>
              <p
                v-if="check.description"
                class="mt-0.5 text-[11px] text-muted"
              >
                {{ check.description }}
              </p>
            </div>
          </component>
        </li>
      </ul>
    </template>
  </UPopover>
</template>
