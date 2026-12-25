import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  icon?: ReactNode
  hint?: string
  danger?: boolean
  disabled?: string | false
  checked?: boolean
  onSelect: () => void
}

/** Dropdown menu. `null` entries are separators, strings are section headings. */
export function Menu(props: {
  label: string
  button: ReactNode
  className?: string
  align?: 'left' | 'right'
  items: (MenuItem | string | null)[]
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('keydown', close)
    root.current?.querySelector<HTMLElement>('[role=menuitem]:not(:disabled)')?.focus()
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...root.current!.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')]
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }

  return (
    <div className="menu-root" ref={root}>
      <button
        className={props.className ?? 'btn'}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={props.label}
        title={props.label}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
      >
        {props.button}
      </button>
      {open && (
        <div className={`menu ${props.align ?? 'right'}`} role="menu" onKeyDown={move} onClick={(e) => e.stopPropagation()}>
          {props.items.map((it, i) =>
            it === null ? (
              <hr key={i} />
            ) : typeof it === 'string' ? (
              <div key={i} className="menu-heading">
                {it}
              </div>
            ) : (
              <button
                key={i}
                role="menuitem"
                className={it.danger ? 'danger' : ''}
                disabled={!!it.disabled}
                title={it.disabled || undefined}
                onClick={() => {
                  setOpen(false)
                  it.onSelect()
                }}
              >
                <span className="menu-icon">{it.checked ? '✓' : it.icon}</span>
                <span className="menu-label">{it.label}</span>
                {it.hint && <span className="menu-hint">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}
