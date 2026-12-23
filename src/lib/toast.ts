'use client'
export type Toast = { id: number; text: string; undo?: () => void }

let toasts: Toast[] = []
let nextId = 0
const listeners = new Set<() => void>()
const emit = () => { for (const fn of listeners) fn() }

export const toastStore = {
  subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } },
  get: () => toasts,
  dismiss(id: number) { toasts = toasts.filter((t) => t.id !== id); emit() },
}

export function toast(text: string, undo?: () => void) {
  const id = ++nextId
  toasts = [...toasts.slice(-2), { id, text, undo }]
  emit()
  setTimeout(() => toastStore.dismiss(id), undo ? 8000 : 4000)
}
