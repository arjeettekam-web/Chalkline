import DOMPurify from 'dompurify'
import { ArrowLeft, ArrowRight, Menu as MenuIcon } from 'lucide-react'
import { marked } from 'marked'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ThemePicker } from '../ui/ThemePicker'
import { APP_VERSION, imageUrl, PAGES, slug } from './pages'

/** A Mermaid diagram as a picture. Kept apart from the editor's code so the guide does not load the canvas. */
async function mermaidPreview(code: string) {
  const { renderAsync } = await import('pele/lazy')
  const { svg } = await renderAsync(code.trim())
  // Shown through <img>, so nothing inside the SVG can run.
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** "#/3d/layers" is the page "3d", scrolled to its heading "Layers". */
const readHash = () => {
  const [, page = '', heading = ''] = location.hash.split('/')
  return { page: PAGES.some((p) => p.id === page) ? page : PAGES[0].id, heading }
}

function render(markdown: string) {
  // {since 0.2.0} marks what a version added.
  const marked_ = markdown.replace(/\{since (\d+\.\d+\.\d+)\}/g, '<span class="since">New in $1</span>')
  const html = DOMPurify.sanitize(marked.parse(marked_, { gfm: true, async: false }))
  const box = document.createElement('div')
  box.innerHTML = html
  const headings: { id: string; text: string }[] = []
  for (const h of box.querySelectorAll('h2, h3')) {
    h.id = slug(h.textContent ?? '')
    if (h.tagName === 'H2') headings.push({ id: h.id, text: h.textContent ?? '' })
  }
  for (const img of box.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? ''
    if (!/^[a-z]+:/i.test(src)) img.src = imageUrl(src) ?? src
    img.loading = 'lazy'
  }
  for (const a of box.querySelectorAll('a')) {
    if (a.getAttribute('href')?.startsWith('#/')) continue
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
  for (const table of box.querySelectorAll('table')) {
    const wrap = document.createElement('div')
    wrap.className = 'table-wrap'
    table.replaceWith(wrap)
    wrap.append(table)
  }
  return { html: box.innerHTML, headings }
}

export function Docs() {
  const [at, setAt] = useState(readHash)
  const [menuOpen, setMenuOpen] = useState(false)
  const article = useRef<HTMLElement>(null)
  const page = PAGES.find((p) => p.id === at.page)!
  const index = PAGES.indexOf(page)
  const { html, headings } = useMemo(() => render(page.markdown), [page])

  useEffect(() => {
    const on = () => {
      setAt(readHash())
      setMenuOpen(false)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  useEffect(() => {
    document.title = `${page.title} – Boardwright guide`
    const el = article.current!
    el.innerHTML = html
    // ```mermaid blocks are drawn as diagrams.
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
  }, [html, page.title])

  useEffect(() => {
    const target = at.heading && document.getElementById(at.heading)
    if (target) target.scrollIntoView()
    else article.current?.closest('main')?.scrollTo(0, 0)
  }, [at, html])

  return (
    <div className="docs">
      <header className="docs-top">
        <button className="icon-btn docs-menu" aria-label="Pages" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
          <MenuIcon size={18} />
        </button>
        <a className="brand" href="#/start">
          <img src="../icon.svg" alt="" width={24} height={24} />
          <span>Boardwright guide</span>
        </a>
        <span className="docs-version" title="The version of Boardwright this guide describes">
          Version {APP_VERSION}
        </span>
        <div className="grow" />
        <a className="btn primary" href="../">
          Open Boardwright
        </a>
        <ThemePicker />
      </header>

      <nav className={`docs-nav${menuOpen ? ' open' : ''}`} aria-label="Guide pages">
        {PAGES.map((p) => (
          <a key={p.id} href={`#/${p.id}`} aria-current={p.id === page.id ? 'page' : undefined}>
            {p.title}
          </a>
        ))}
      </nav>

      <main className="docs-main">
        <div className="docs-body">
          <article className="doc-preview" ref={article} />
          <footer className="docs-pager">
            {index > 0 ? (
              <a href={`#/${PAGES[index - 1].id}`}>
                <ArrowLeft size={15} /> {PAGES[index - 1].title}
              </a>
            ) : (
              <span />
            )}
            {index < PAGES.length - 1 && (
              <a href={`#/${PAGES[index + 1].id}`}>
                {PAGES[index + 1].title} <ArrowRight size={15} />
              </a>
            )}
          </footer>
        </div>
        {headings.length > 1 && (
          <aside className="docs-toc" aria-label="On this page">
            <b>On this page</b>
            {headings.map((h) => (
              <a key={h.id} href={`#/${page.id}/${h.id}`}>
                {h.text}
              </a>
            ))}
          </aside>
        )}
      </main>
    </div>
  )
}
