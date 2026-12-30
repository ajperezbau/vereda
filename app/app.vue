<script setup lang="ts">
useHead({
  titleTemplate: title => (title ? `${title} · Vereda` : 'Vereda')
})
</script>

<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
