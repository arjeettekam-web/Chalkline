// Guide Markdown to HTML. Uses no DOM, so the same code runs in the browser and in the build,
// and search engines are served exactly what readers see.
import { Marked } from 'marked'
import { ORDER } from './order.ts'

export const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Address of a guide page, relative to another guide page. */
export function pageHref(from: string, to: string, heading = '') {
  const root = from === ORDER[0].id ? './' : '../'
  return `${root}${to === ORDER[0].id ? '' : `${to}/`}${heading && `#${heading}`}`
}

const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export function render(markdown: string, page: string, imageUrl: (path: string) => string) {
  const headings: { id: string; text: string }[] = []
  const md = new Marked({ gfm: true, async: false })
  md.use({
    renderer: {
      heading({ tokens, depth, text }) {
        const id = slug(text)
        if (depth === 2) headings.push({ id, text })
        return `<h${depth}${depth > 1 ? ` id="${id}"` : ''}>${this.parser.parseInline(tokens)}</h${depth}>\n`
      },
      image({ href, text }) {
        return `<img src="${attr(/^[a-z]+:/i.test(href) ? href : imageUrl(href))}" alt="${attr(text)}" loading="lazy">`
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens)
        // Pages link to each other as #/page or #/page/heading.
        const [, to, heading] = /^#\/([\w-]+)(?:\/([\w-]+))?$/.exec(href) ?? []
        return to ? `<a href="${pageHref(page, to, heading)}">${inner}</a>` : `<a href="${attr(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
      },
    },
  })
  // {since 0.2.0} marks what a version added.
  const html = (md.parse(markdown.replace(/\{since (\d+\.\d+\.\d+)\}/g, '<span class="since">New in $1</span>')) as string)
    .replace(/<table>/g, '<div class="table-wrap"><table>')
    .replace(/<\/table>/g, '</table></div>')
  return { html, headings }
}
