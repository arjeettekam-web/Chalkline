// The guide's pages. Their text lives in docs/guide/*.md; this file only gives them an order and an address.
import { version } from '../../package.json'

const files = import.meta.glob<string>('../../docs/guide/*.md', { query: '?raw', import: 'default', eager: true })
const images = import.meta.glob<string>('../../docs/guide/img/*', { query: '?url', import: 'default', eager: true })

/** Address in the guide (#/id) and the file it is written in. */
const ORDER: [id: string, file: string][] = [
  ['start', '01-getting-started.md'],
  ['files', '02-files.md'],
  ['canvas', '03-canvas.md'],
  ['document', '04-document.md'],
  ['diagram-as-code', '05-diagram-as-code.md'],
  ['3d', '06-3d.md'],
  ['import-export', '07-import-export.md'],
  ['data', '08-data.md'],
  ['shortcuts', '09-shortcuts.md'],
  ['changelog', 'changelog.md'],
]

export interface Page {
  id: string
  title: string
  markdown: string
}

export const PAGES: Page[] = ORDER.map(([id, file]) => {
  const markdown = files[`../../docs/guide/${file}`]
  if (markdown === undefined) throw new Error(`The guide page ${file} is missing.`)
  return { id, markdown, title: /^# (.+)$/m.exec(markdown)?.[1] ?? id }
})

export const imageUrl = (path: string) => images[`../../docs/guide/${path}`]
export const APP_VERSION = version

export const slug = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
