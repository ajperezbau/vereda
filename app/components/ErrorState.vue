<script setup lang="ts">
const props = defineProps<{ message: string, code?: string, title?: string }>()
const emit = defineEmits<{ retry: [] }>()

const help = computed(() => helpForErrorCode(props.code))
</script>

<template>
  <div class="max-w-md text-center">
    <div class="mx-auto grid size-11 place-items-center rounded-xl bg-error/10 ring-1 ring-error/25">
      <UIcon
        name="i-lucide-triangle-alert"
        class="size-5 text-error"
      />
    </div>
    <h2 class="mt-3 text-base font-semibold text-highlighted">
      {{ title ?? 'No se pudo cargar' }}
    </h2>
    <p class="mt-1.5 text-sm leading-relaxed text-muted">
      {{ message }}
    </p>
    <p
      v-if="help"
      class="mt-2 inline-block rounded-lg bg-elevated px-3 py-2 text-xs text-toned"
    >
      {{ help }}
    </p>
    <div class="mt-4 flex justify-center">
      <UButton
        icon="i-lucide-refresh-cw"
        label="Reintentar"
        color="neutral"
        variant="subtle"
        size="sm"
        @click="emit('retry')"
      />
    </div>
  </div>
</template>
