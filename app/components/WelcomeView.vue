<script setup lang="ts">
const shortcuts = [
  { keys: ['→', 'J'], label: 'Parada siguiente' },
  { keys: ['←', 'K'], label: 'Parada anterior' },
  { keys: ['T'], label: 'Mostrar u ocultar tests' },
  { keys: ['C'], label: 'Comentar línea o rango' },
  { keys: ['?'], label: 'Ayuda de atajos' }
]
</script>

<template>
  <div class="flex-1 min-h-0 overflow-y-auto">
    <div class="mx-auto max-w-3xl px-6 py-10 sm:py-14">
      <div class="flex flex-col items-start gap-3">
        <UBadge
          label="Fase 0 · Fundaciones"
          color="primary"
          variant="subtle"
          size="xs"
        />
        <h1 class="text-2xl sm:text-3xl font-semibold tracking-tight text-highlighted text-balance">
          Revisa una PR como un tour guiado
        </h1>
        <p class="max-w-xl text-sm sm:text-base text-muted">
          Genera una guía con tu agente CLI, recórrela con el teclado junto al diff,
          marca lo que ya viste y envía tus comentarios como una review atómica.
          Todo tu progreso se guarda en este navegador.
        </p>
      </div>

      <PreflightPanel class="mt-8" />

      <section class="mt-6 rounded-xl border border-default bg-elevated/40 px-5 py-4">
        <h2 class="text-sm font-semibold text-highlighted">
          Atajos
        </h2>
        <ul class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <li
            v-for="shortcut in shortcuts"
            :key="shortcut.label"
            class="flex items-center gap-2 text-xs text-muted"
          >
            <span class="flex items-center gap-1">
              <UKbd
                v-for="key in shortcut.keys"
                :key="key"
                :value="key"
              />
            </span>
            <span>{{ shortcut.label }}</span>
          </li>
        </ul>
        <p class="mt-3 text-xs text-dimmed">
          Pulsa <UKbd value="?" /> en cualquier momento para ver esta lista.
        </p>
      </section>
    </div>
  </div>
</template>
