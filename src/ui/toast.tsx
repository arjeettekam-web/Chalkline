import { X } from 'lucide-react'
import { useSyncExternalStore } from 'react'

interface Toast {
  id: number
  text: string
  kind: 'info' | 'error'
  action?: { label: string; run: () => void }
}

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

/** Errors and toasts with an action stay until dismissed. */
export function toast(text: string, opts: { kind?: Toast['kind']; action?: Toast['action']; sticky?: boolean } = {}) {
  const id = nextId++
  toasts = [...toasts.slice(-3), { id, text, kind: opts.kind ?? 'info', action: opts.action }]
  emit()
  if (!opts.sticky && opts.kind !== 'error') setTimeout(() => dismiss(id), opts.action ? 8000 : 4000)
  return id
}

export const toastError = (e: unknown) =>
  toast(e instanceof Error ? e.message : String(e), { kind: 'error' })

export function Toasts() {
  const list = useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => toasts,
  )
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span>{t.text}</span>
          {t.action && (
            <button
              className="btn small"
              onClick={() => {
                t.action!.run()
                dismiss(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
          <button className="icon-btn" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}
