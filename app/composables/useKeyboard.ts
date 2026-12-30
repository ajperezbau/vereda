/** Estado compartido del diálogo de atajos. */
export function useShortcutsDialogState() {
  return useState('shortcuts-dialog-open', () => false)
}

/** Atajos globales mínimos de la Fase 0. Los del tour (J/K, T, C…) llegan en fases 2–4. */
export function useShortcutsDialog() {
  const open = useShortcutsDialogState()

  function onKeydown(event: KeyboardEvent) {
    if (event.key !== '?') return
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (isEditableTarget(event.target)) return
    event.preventDefault()
    open.value = !open.value
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

  return { open }
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}
