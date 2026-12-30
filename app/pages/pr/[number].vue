<script setup lang="ts">
const route = useRoute()
const store = usePrDetailStore()

const repo = computed(() => (typeof route.query.repo === 'string' ? route.query.repo : ''))
const number = computed(() => Number(route.params.number))

function reload() {
  if (repo.value && Number.isInteger(number.value) && number.value > 0) {
    store.load(repo.value, number.value)
  }
}

watch([repo, number], reload, { immediate: true })

useHead({
  title: computed(() => {
    const pr = store.detail?.pr
    return pr ? `${pr.title} · #${pr.number}` : `PR #${route.params.number}`
  })
})
</script>

<template>
  <div
    v-if="!repo || !Number.isInteger(number) || number <= 0"
    class="grid flex-1 place-items-center px-6 text-center"
  >
    <div class="max-w-sm">
      <UIcon
        name="i-lucide-link"
        class="mx-auto size-6 text-dimmed"
      />
      <p class="mt-3 text-sm font-medium text-toned">
        Falta el repositorio de la PR
      </p>
      <p class="mt-1 text-xs text-muted">
        Abre la PR desde la lista o pega su URL completa: https://github.com/owner/repo/pull/N
      </p>
      <UButton
        to="/"
        label="Volver al inicio"
        color="neutral"
        variant="subtle"
        size="sm"
        class="mt-4"
      />
    </div>
  </div>

  <div
    v-else-if="store.pending && !store.detail"
    class="flex-1 overflow-hidden p-6"
    aria-busy="true"
  >
    <div class="space-y-4">
      <div class="h-3 w-40 animate-pulse rounded bg-elevated" />
      <div class="h-6 w-2/3 animate-pulse rounded bg-elevated" />
      <div class="h-3 w-1/2 animate-pulse rounded bg-elevated" />
    </div>
    <div class="mt-8 flex h-[60%] min-h-0 gap-4">
      <div class="hidden w-72 shrink-0 animate-pulse rounded-xl bg-elevated md:block" />
      <div class="flex-1 animate-pulse rounded-xl bg-elevated" />
    </div>
  </div>

  <div
    v-else-if="store.error"
    class="grid flex-1 place-items-center p-8"
  >
    <ErrorState
      title="No se pudo cargar la PR"
      :message="store.error.message"
      :code="store.error.code"
      @retry="reload"
    />
  </div>

  <PrWorkspace
    v-else-if="store.detail"
    :detail="store.detail"
  />

  <div
    v-else
    class="grid flex-1 place-items-center p-8"
  >
    <ErrorState
      title="No se pudo cargar la PR"
      message="La PR no devolvió datos."
      @retry="reload"
    />
  </div>
</template>
