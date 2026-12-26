// The guide's pages with their text, which lives in docs/guide/*.md. Order and addresses: order.ts.
import { version } from '../../package.json'
import { ORDER, type Entry } from './order'

const files = import.meta.glob<string>('../../docs/guide/*.md', { query: '?raw', import: 'default', eager: true })
const images = import.meta.glob<string>('../../docs/guide/img/*', { query: '?url', import: 'default', eager: true })

export interface Page extends Entry {
  /** The page's own heading, used in the menu. */
  heading: string
  markdown: string
}

export const PAGES: Page[] = ORDER.map((entry) => {
  const markdown = files[`../../docs/guide/${entry.file}`]
  if (markdown === undefined) throw new Error(`The guide page ${entry.file} is missing.`)
  return { ...entry, markdown, heading: /^# (.+)$/m.exec(markdown)?.[1] ?? entry.id }
})

export const imageUrl = (path: string) => images[`../../docs/guide/${path}`] ?? path
export const APP_VERSION = version
