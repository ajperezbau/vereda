<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const shortcuts = [
  { keys: ['→', 'J'], label: 'Parada siguiente' },
  { keys: ['←', 'K'], label: 'Parada anterior' },
  { keys: ['T'], label: 'Mostrar u ocultar los tests del bloque' },
  { keys: ['C'], label: 'Comentar la línea seleccionada' },
  { keys: ['?'], label: 'Abrir esta ayuda' },
  { keys: ['Esc'], label: 'Cerrar diálogos' }
]
</script>

<template>
  <UModal
    v-model:open="open"
    title="Atajos de teclado"
    description="Se ignoran mientras escribes en un campo."
  >
    <template #body>
      <dl class="space-y-3">
        <div
          v-for="shortcut in shortcuts"
          :key="shortcut.label"
          class="flex items-center justify-between gap-4"
        >
          <dt class="text-sm text-muted">
            {{ shortcut.label }}
          </dt>
          <dd class="flex shrink-0 gap-1">
            <UKbd
              v-for="key in shortcut.keys"
              :key="key"
              :value="key"
            />
          </dd>
        </div>
      </dl>
    </template>
  </UModal>
</template>
