// Build step for search engines. Without it they would find one page with no text in it:
//  - a real HTML file for every guide page, at /docs/<page>/
//  - sitemap.xml and robots.txt
//  - the site's address filled into index.html
import { readFileSync } from 'node:fs'
import { marked } from 'marked'
import type { Plugin } from 'vite'
import { ORDER, type Entry } from '../src/docs/order.ts'
import { pageHref, render } from '../src/docs/render.ts'

/** Where the app is published. Forks: set SITE_URL when building. */
const SITE = (process.env.SITE_URL ?? 'https://boardwright.cogoworld.in').replace(/\/$/, '')

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const urlOf = (p: Entry) => `${SITE}/docs/${p === ORDER[0] ? '' : `${p.id}/`}`

const head = (p: Entry) => `<title>${esc(p.title)}</title>
    <meta name="description" content="${esc(p.description)}" />
    <link rel="canonical" href="${urlOf(p)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Boardwright" />
    <meta property="og:title" content="${esc(p.title)}" />
    <meta property="og:description" content="${esc(p.description)}" />
    <meta property="og:url" content="${urlOf(p)}" />
    <meta property="og:image" content="${SITE}/og.png" />
    <meta name="twitter:card" content="summary_large_image" />`

export function seo(): Plugin {
  return {
    name: 'boardwright-seo',
    enforce: 'post',
    transformIndexHtml: (html) => html.replaceAll('%SITE%', SITE),
    configureServer(server) {
      // While developing, every guide address is served by the one guide page.
      server.middlewares.use((req, _res, next) => {
        if (/^\/docs\/[\w-]+\/?(\?|$)/.test(req.url ?? '')) req.url = '/docs/index.html'
        next()
      })
    },
    generateBundle(_options, bundle) {
      const template = bundle['docs/index.html']
      if (template?.type !== 'asset') throw new Error('The guide page is missing from the build.')
      const source = String(template.source)
      const pictures = new Map(
        Object.values(bundle).flatMap((f) => (f.type === 'asset' ? f.originalFileNames.map((n) => [n, f.fileName] as const) : [])),
      )
      const text = new Map(ORDER.map((p) => [p, readFileSync(`docs/guide/${p.file}`, 'utf8')]))
      const heading = (p: Entry) => /^# (.+)$/m.exec(text.get(p)!)?.[1] ?? p.id

      for (const p of ORDER) {
        const first = p === ORDER[0]
        const up = first ? '../' : '../../'
        const { html } = render(text.get(p)!, p.id, (path) => {
          const file = pictures.get(`docs/guide/${path}`)
          if (!file) throw new Error(`${p.file} shows ${path}, which is not in the build.`)
          return up + file
        })
        const nav = ORDER.map((o) => `<a href="${pageHref(p.id, o.id)}"${o === p ? ' aria-current="page"' : ''}>${marked.parseInline(heading(o))}</a>`).join('')
        // The guide's script replaces this with the same page plus its controls.
        const body =
          `<div class="docs"><header class="docs-top"><span class="brand">Boardwright guide</span><div class="grow"></div><a class="btn primary" href="${up}">Open Boardwright</a></header>` +
          `<nav class="docs-nav" aria-label="Guide pages">${nav}</nav><main class="docs-main"><div class="docs-body"><article class="doc-preview">${html}</article></div></main></div>`
        const page = (first ? source : source.replaceAll('="../', '="../../'))
          .replace('<!--guide-head-->', () => head(p))
          .replace('<!--guide-body-->', () => body)
        if (first) template.source = page
        else this.emitFile({ type: 'asset', fileName: `docs/${p.id}/index.html`, source: page })
      }

      const urls = [`${SITE}/`, ...ORDER.map(urlOf)].map((u) => `  <url><loc>${u}</loc></url>`).join('\n')
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` })
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n` })
    },
  }
}
