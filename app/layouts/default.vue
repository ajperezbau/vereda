<script setup lang="ts">
const { open: shortcutsOpen } = useShortcutsDialog()
</script>

<template>
  <div class="flex h-dvh overflow-hidden bg-default text-default">
    <AppSidebar />
    <main class="flex min-w-0 flex-1 flex-col overflow-hidden">
      <slot />
    </main>
    <ShortcutsDialog v-model:open="shortcutsOpen" />
  </div>
</template>
