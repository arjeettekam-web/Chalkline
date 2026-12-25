import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Extension } from '@codemirror/state'
import { EditorView, keymap, placeholder } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { mermaidPreview } from './mermaid'

const highlight = HighlightStyle.define([
  { tag: t.heading1, fontSize: '1.6em', fontWeight: '700' },
  { tag: t.heading2, fontSize: '1.3em', fontWeight: '700' },
  { tag: [t.heading3, t.heading4, t.heading5, t.heading6], fontSize: '1.1em', fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.link, t.url], color: 'var(--accent)' },
  { tag: [t.monospace, t.content], fontFamily: 'inherit' },
  { tag: t.monospace, fontFamily: 'var(--mono)', fontSize: '0.92em' },
  { tag: [t.processingInstruction, t.meta, t.quote, t.contentSeparator], color: 'var(--muted)' },
])

const wrap = (mark: string) => (view: EditorView) => {
  view.dispatch(
    view.state.changeByRange((r) => ({
      changes: [{ from: r.from, insert: mark }, { from: r.to, insert: mark }],
      range: r.extend(r.from + mark.length, r.to + mark.length),
    })),
  )
  return true
}

export interface DocHandle {
  /** Replaces the text without reporting it as a user edit. */
  set(text: string): void
}

export const DocEditor = forwardRef<DocHandle, { initial: string; onChange: (text: string) => void }>(function DocEditor(props, ref) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const onChange = useRef(props.onChange)
  onChange.current = props.onChange
  const silent = useRef(false)

  useEffect(() => {
    const extensions: Extension[] = [
      history(),
      keymap.of([{ key: 'Mod-b', run: wrap('**') }, { key: 'Mod-i', run: wrap('_') }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(highlight),
      EditorView.lineWrapping,
      placeholder('Write notes, specs or decisions in Markdown…'),
      EditorView.contentAttributes.of({ 'aria-label': 'Document', spellcheck: 'true' }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && !silent.current) onChange.current(u.state.doc.toString())
      }),
    ]
    const v = new EditorView({ parent: host.current!, state: EditorState.create({ doc: props.initial, extensions }) })
    view.current = v
    return () => v.destroy()
    // The editor owns the text after it is created.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useImperativeHandle(ref, () => ({
    set(text) {
      const v = view.current
      if (!v || v.state.doc.toString() === text) return
      silent.current = true
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } })
      silent.current = false
    },
  }))

  return <div className="doc-editor" ref={host} />
})

export function DocPreview({ text }: { text: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = host.current!
    el.innerHTML = DOMPurify.sanitize(marked.parse(text, { gfm: true, async: false }))
    for (const a of el.querySelectorAll('a')) {
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
    }
    for (const box of el.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) box.disabled = true
    // ```mermaid blocks are shown as diagrams.
    for (const code of el.querySelectorAll('pre > code.language-mermaid')) {
      const pre = code.parentElement!
      mermaidPreview(code.textContent ?? '').then(
        (src) => {
          const img = document.createElement('img')
          img.src = src
          img.alt = 'Diagram'
          img.className = 'doc-diagram'
          pre.replaceWith(img)
        },
        () => {},
      )
    }
  }, [text])
  return <div className="doc-preview" ref={host} />
}
