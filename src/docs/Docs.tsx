import { ArrowLeft, ArrowRight, Menu as MenuIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ThemePicker } from '../ui/ThemePicker'
import { APP_VERSION, imageUrl, PAGES } from './pages'
import { pageHref, render } from './render'

/** A Mermaid diagram as a picture. Kept apart from the editor's code so the guide does not load the canvas. */
async function mermaidPreview(code: string) {
  const { renderAsync } = await import('pele/lazy')
  const { svg } = await renderAsync(code.trim())
  // Shown through <img>, so nothing inside the SVG can run.
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** The page this address is for: /docs/3d/ is "3d", /docs/ is the first page. */
const pageId = /\/docs\/([\w-]+)\/?$/.exec(location.pathname)?.[1]
const page = PAGES.find((p) => p.id === pageId) ?? PAGES[0]
const index = PAGES.indexOf(page)

// Until 0.3.1 the pages were at /docs/#/3d/layers; keep those links working.
const [, oldPage, oldHeading] = /^#\/([\w-]+)(?:\/([\w-]+))?$/.exec(location.hash) ?? []
if (PAGES.some((p) => p.id === oldPage)) location.replace(pageHref(page.id, oldPage, oldHeading))

const { html, headings } = render(page.markdown, page.id, imageUrl)
const href = (id: string) => pageHref(page.id, id)
/** From this page to the app's own folder. */
const home = index === 0 ? '../' : '../../'

export function Docs() {
  const [menuOpen, setMenuOpen] = useState(false)
  const article = useRef<HTMLElement>(null)

  useEffect(() => {
    document.title = page.title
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
    // The browser looked for the heading before it was on the page.
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  }, [])

  return (
    <div className="docs">
      <header className="docs-top">
        <button className="icon-btn docs-menu" aria-label="Pages" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
          <MenuIcon size={18} />
        </button>
        <a className="brand" href={href(PAGES[0].id)}>
          <img src={`${home}icon.svg`} alt="" width={24} height={24} />
          <span>Boardwright guide</span>
        </a>
        <span className="docs-version" title="The version of Boardwright this guide describes">
          Version {APP_VERSION}
        </span>
        <div className="grow" />
        <a className="btn primary" href={home}>
          Open Boardwright
        </a>
        <ThemePicker />
      </header>

      <nav className={`docs-nav${menuOpen ? ' open' : ''}`} aria-label="Guide pages">
        {PAGES.map((p) => (
          <a key={p.id} href={href(p.id)} aria-current={p.id === page.id ? 'page' : undefined}>
            {p.heading}
          </a>
        ))}
      </nav>

      <main className="docs-main">
        <div className="docs-body">
          <article className="doc-preview" ref={article} />
          <footer className="docs-pager">
            {index > 0 ? (
              <a href={href(PAGES[index - 1].id)}>
                <ArrowLeft size={15} /> {PAGES[index - 1].heading}
              </a>
            ) : (
              <span />
            )}
            {index < PAGES.length - 1 && (
              <a href={href(PAGES[index + 1].id)}>
                {PAGES[index + 1].heading} <ArrowRight size={15} />
              </a>
            )}
          </footer>
        </div>
        {headings.length > 1 && (
          <aside className="docs-toc" aria-label="On this page">
            <b>On this page</b>
            {headings.map((h) => (
              <a key={h.id} href={`#${h.id}`}>
                {h.text}
              </a>
            ))}
          </aside>
        )}
      </main>
    </div>
  )
}
