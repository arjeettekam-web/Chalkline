import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

/** Modal built on <dialog>: focus trap and Escape come from the browser. */
export function Modal(props: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className={`modal${props.wide ? ' wide' : ''}`}
      aria-label={props.title}
      onCancel={(e) => {
        e.preventDefault()
        props.onClose()
      }}
      onMouseDown={(e) => e.target === ref.current && props.onClose()}
    >
      <div className="modal-body">
        <h2>{props.title}</h2>
        {props.children}
      </div>
    </dialog>
  )
}

type Ask =
  | { type: 'confirm'; title: string; body: string; confirm: string; danger?: boolean; resolve: (ok: boolean) => void }
  | { type: 'prompt'; title: string; label: string; initial: string; confirm: string; resolve: (v: string | null) => void }

let current: Ask | null = null
const listeners = new Set<() => void>()
const set = (a: Ask | null) => {
  current = a
  listeners.forEach((l) => l())
}

export const confirmDialog = (o: { title: string; body: string; confirm: string; danger?: boolean }) =>
  new Promise<boolean>((resolve) => set({ type: 'confirm', ...o, resolve }))

export const promptDialog = (o: { title: string; label: string; initial?: string; confirm: string }) =>
  new Promise<string | null>((resolve) => set({ type: 'prompt', initial: '', ...o, resolve }))

export function Dialogs() {
  const ask = useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => current,
  )
  if (!ask) return null
  return <AskDialog key={ask.title} ask={ask} />
}

function AskDialog({ ask }: { ask: Ask }) {
  const [value, setValue] = useState(ask.type === 'prompt' ? ask.initial : '')
  const cancel = () => {
    if (ask.type === 'confirm') ask.resolve(false)
    else ask.resolve(null)
    set(null)
  }
  return (
    <Modal title={ask.title} onClose={cancel}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (ask.type === 'confirm') ask.resolve(true)
          else ask.resolve(value.trim() || null)
          set(null)
        }}
      >
        {ask.type === 'confirm' ? (
          <p>{ask.body}</p>
        ) : (
          <label className="field">
            <span>{ask.label}</span>
            <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} />
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="btn" onClick={cancel}>
            Cancel
          </button>
          <button type="submit" className={`btn ${ask.type === 'confirm' && ask.danger ? 'danger' : 'primary'}`} autoFocus={ask.type === 'confirm'}>
            {ask.confirm}
          </button>
        </div>
      </form>
    </Modal>
  )
}
