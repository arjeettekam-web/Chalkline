import { useEffect, useState } from 'react'
import { CODE_EXAMPLES } from '../templates'
import { Modal } from '../ui/dialog'
import { mermaidPreview } from './mermaid'

export function CodeDialog(props: {
  /** Set when editing a diagram that was made from code. */
  initial?: string
  onClose: () => void
  onApply: (code: string) => Promise<void>
}) {
  const [code, setCode] = useState(props.initial ?? CODE_EXAMPLES[0].code)
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      if (!code.trim()) {
        setPreview(null)
        setError(null)
        return
      }
      mermaidPreview(code).then(
        (url) => live && (setPreview(url), setError(null)),
        (e) => live && setError(e instanceof Error ? e.message : String(e)),
      )
    }, 250)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [code])

  const apply = async () => {
    setBusy(true)
    try {
      await props.onApply(code)
      props.onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Modal title={props.initial ? 'Edit diagram code' : 'Diagram as code'} onClose={props.onClose} wide>
      <div className="code-dialog">
        <div className="code-side">
          <div className="code-bar">
            <span>Mermaid</span>
            <select
              aria-label="Load an example"
              value=""
              onChange={(e) => {
                const ex = CODE_EXAMPLES.find((x) => x.name === e.target.value)
                if (ex) setCode(ex.code)
              }}
            >
              <option value="">Load an example…</option>
              {CODE_EXAMPLES.map((x) => (
                <option key={x.name}>{x.name}</option>
              ))}
            </select>
          </div>
          <textarea
            aria-label="Diagram code"
            spellCheck={false}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void apply()
              if (e.key === 'Tab') {
                e.preventDefault()
                const t = e.currentTarget
                t.setRangeText('  ', t.selectionStart, t.selectionEnd, 'end')
                setCode(t.value)
              }
            }}
          />
        </div>
        <div className="code-preview">
          {preview ? <img src={preview} alt="Diagram preview" /> : <p className="note">Type Mermaid code to see the diagram.</p>}
          {error && (
            <pre className="code-error" role="alert">
              {error}
            </pre>
          )}
        </div>
      </div>
      <div className="modal-actions">
        <span className="note grow">The diagram lands on the canvas as editable shapes. Select it later to change its code.</span>
        <button className="btn" onClick={props.onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy || !!error || !code.trim()} onClick={() => void apply()}>
          {props.initial ? 'Update diagram' : 'Add to canvas'}
        </button>
      </div>
    </Modal>
  )
}
