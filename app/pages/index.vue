<script setup lang="ts">
const route = useRoute()
const workspace = useWorkspaceStore()

watch(
  () => route.query.fixtures,
  (value) => {
    if (value !== undefined) workspace.loadFixtures()
  },
  { immediate: true }
)

useHead({ title: 'Revisa PRs como un tour guiado' })
</script>

<template>
  <PrWorkspace
    v-if="workspace.selectedPr"
    :pr="workspace.selectedPr"
  />
  <WelcomeView v-else />
</template>
