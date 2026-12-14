import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Toast {
  id: number
  message: string
  kind: 'info' | 'error'
}

/** Snackbar messages. */
export const useToastStore = defineStore('toast', () => {
  const toasts = ref<Toast[]>([])
  let next = 1

  function show(
    message: string,
    kind: Toast['kind'] = 'info',
    ms = kind === 'error' ? 8000 : 4000,
  ) {
    const id = next++
    toasts.value.push({ id, message, kind })
    setTimeout(() => dismiss(id), ms)
  }

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  /** Shows an error from a failed action. */
  function error(e: unknown, prefix?: string) {
    const message = e instanceof Error ? e.message : String(e)
    show(prefix ? `${prefix}: ${message}` : message, 'error')
  }

  return { toasts, show, dismiss, error }
})
