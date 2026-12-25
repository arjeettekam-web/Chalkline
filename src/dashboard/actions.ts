import type { LibraryItems } from '@excalidraw/excalidraw/types'
import type { Imported } from '../formats/import'
import { restoreBackup } from '../store/backup'
import { createFile, getKv, setKv } from '../store/db'
import type { Template } from '../templates'
import { toast, toastError } from '../ui/toast'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export async function addToLibrary(items: LibraryItems) {
  const have = (await getKv<LibraryItems>('library')) ?? []
  const ids = new Set(have.map((i) => i.id))
  const fresh = items.filter((i) => !ids.has(i.id))
  await setKv('library', [...fresh, ...have])
  return fresh.length
}

/** Turns imported files into new Boardwright files. Returns the ids created. */
export async function importAsNewFiles(files: File[], folderId: string | null): Promise<string[]> {
  const created: string[] = []
  const notes: string[] = []
  const { readImport } = await import('../formats/import')
  for (const file of files) {
    try {
      const items: Imported[] = await readImport(file)
      for (const it of items) {
        if (it.kind === 'scene')
          created.push(await createFile({ title: it.title, folderId, content: { elements: it.elements, background: null, view: 'canvas' }, assets: it.assets }))
        else if (it.kind === 'seed') created.push(await createFile({ title: it.title, folderId, content: { seed: it.seed, view: 'canvas' } }))
        else if (it.kind === 'doc') created.push(await createFile({ title: it.title, folderId, excerpt: excerptOf(it.doc), content: { doc: it.doc, view: 'doc' } }))
        else if (it.kind === 'library') notes.push(`${plural(await addToLibrary(it.items), 'shape')} added to your library`)
        else {
          const r = await restoreBackup(it.backup)
          created.push(...r.ids)
          notes.push(`${plural(r.ids.length, 'file')} restored${r.skipped ? `, ${r.skipped} already here` : ''}`)
        }
      }
    } catch (e) {
      toastError(e)
    }
  }
  if (notes.length) toast(notes.join('. ') + '.')
  else if (created.length > 1) toast(`${plural(created.length, 'file')} imported.`)
  return created
}

export const excerptOf = (doc: string) =>
  doc.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`|~-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220)

export const createFromTemplate = (t: Template | null, folderId: string | null) =>
  createFile({
    title: t ? t.name : 'Untitled',
    folderId,
    excerpt: t?.doc ? excerptOf(t.doc) : undefined,
    content: {
      doc: t?.doc ?? '',
      seed: t?.mermaid ? { mermaid: t.mermaid } : undefined,
      view: t?.doc && t.mermaid ? 'split' : t?.doc ? 'doc' : t ? 'canvas' : 'split',
    },
  })
