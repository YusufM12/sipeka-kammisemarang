import { reactive } from 'vue'

/**
 * Notifikasi singkat global.
 *
 *   const toast = useToast()
 *   toast.success('Data tersimpan.')
 *   toast.error(error)   // menerima string atau Error/ApiError
 */

const state = reactive({ items: [] })

let nextId = 1

function push(type, message, timeout = 4500) {
  const id = nextId++

  const text = typeof message === 'string' ? message : message?.message || 'Terjadi kesalahan.'

  state.items.push({ id, type, text })

  if (timeout > 0) {
    setTimeout(() => dismiss(id), timeout)
  }

  return id
}

function dismiss(id) {
  const index = state.items.findIndex((item) => item.id === id)

  if (index !== -1) state.items.splice(index, 1)
}

export function useToast() {
  return {
    items: state.items,
    success: (message) => push('success', message),
    error: (message) => push('error', message, 7000),
    info: (message) => push('info', message),
    dismiss,
  }
}
