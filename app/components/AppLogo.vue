<script setup lang="ts">
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
</script>

<template>
  <span class="inline-flex items-center gap-2.5 select-none">
    <span class="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary ring-1 ring-primary/25">
      <UIcon
        name="i-lucide-route"
        class="size-4"
      />
    </span>
    <span
      v-if="!compact"
      class="text-[15px] font-semibold tracking-tight text-highlighted"
    >Vereda</span>
  </span>
</template>
