import { loadFromBlob, loadLibraryFromBlob } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFileData, LibraryItems } from '@excalidraw/excalidraw/types'
import { isBackup, type Backup } from '../store/backup'
import type { Seed } from '../store/db'
import { importDrawio } from './drawio'
import { IMPORT_FORMATS } from './files'

export type Imported =
  | { kind: 'scene'; title: string; elements: ExcalidrawElement[]; assets: BinaryFileData[]; background?: string }
  | { kind: 'seed'; title: string; seed: Seed }
  | { kind: 'doc'; title: string; doc: string }
  | { kind: 'library'; items: LibraryItems }
  | { kind: 'backup'; backup: Backup }

const readDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(fr.result as string)
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(blob)
  })

async function imageSeed(file: Blob, title: string): Promise<Imported> {
  const dataURL = await readDataUrl(file)
  const img = new Image()
  img.src = dataURL
  await img.decode().catch(() => {
    throw new Error(`“${title}” is not an image this browser can show.`)
  })
  // SVGs without a size report 0; give them something sensible.
  const w = img.naturalWidth || 400, h = img.naturalHeight || 300
  const scale = Math.min(1, 900 / Math.max(w, h))
  const id = crypto.randomUUID() as BinaryFileData['id']
  return {
    kind: 'seed',
    title,
    seed: {
      skeleton: [{ type: 'image', fileId: id, x: 0, y: 0, width: w * scale, height: h * scale, status: 'saved' }],
      assets: [{ id, dataURL: dataURL as BinaryFileData['dataURL'], mimeType: (file.type || 'image/png') as BinaryFileData['mimeType'], created: Date.now() }],
    },
  }
}

async function scene(file: Blob, title: string): Promise<Imported> {
  const data = await loadFromBlob(file, null, null)
  return {
    kind: 'scene',
    title,
    elements: data.elements.filter((e) => !e.isDeleted),
    assets: Object.values(data.files),
    background: data.appState.viewBackgroundColor,
  }
}

const drawio = async (xml: string, title: string): Promise<Imported[]> =>
  (await importDrawio(xml)).map((p, _i, all) => ({
    kind: 'seed' as const,
    title: all.length > 1 && p.name ? `${title} – ${p.name}` : title,
    seed: { skeleton: p.skeleton, assets: p.assets },
  }))

/** Reads a file in any supported format. One file can hold several drawings. */
export async function readImport(file: File): Promise<Imported[]> {
  const name = file.name
  const ext = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? ''
  const title = name.replace(/(\.excalidraw|\.drawio|\.boardwright|\.chalkline)?\.[a-z0-9]+$/i, '') || 'Imported'

  if (ext === '.excalidrawlib') return [{ kind: 'library', items: await loadLibraryFromBlob(file) }]
  if (['.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) return [await imageSeed(file, title)]
  if (ext === '.png') return [await scene(file, title).catch(() => imageSeed(file, title))]

  const text = await file.text()
  const head = text.trimStart().slice(0, 300)

  if (ext === '.svg') {
    // draw.io keeps its source in the content attribute of exported SVGs.
    const content = /<svg[^>]*\scontent="([^"]*)"/.exec(text)?.[1]
    if (content?.includes('mxfile')) {
      const xml = new DOMParser().parseFromString(`<x a="${content}"/>`, 'application/xml').documentElement.getAttribute('a')
      if (xml) return drawio(xml, title)
    }
    return [await scene(file, title).catch(() => imageSeed(new Blob([text], { type: 'image/svg+xml' }), title))]
  }
  if (ext === '.drawio' || /^(<\?xml[^>]*>\s*)?<(mxfile|mxGraphModel)/.test(head)) return drawio(text, title)
  if (ext === '.mmd' || ext === '.mermaid') return [{ kind: 'seed', title, seed: { mermaid: text } }]

  if (head.startsWith('{')) {
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error(`“${name}” is damaged: it is not valid JSON.`)
    }
    if (isBackup(json)) return [{ kind: 'backup', backup: json }]
    const type = (json as { type?: string }).type
    if (type === 'excalidrawlib') return [{ kind: 'library', items: await loadLibraryFromBlob(file) }]
    if (type === 'excalidraw') return [await scene(new Blob([text], { type: 'application/json' }), title)]
    throw new Error(`“${name}” is a JSON file, but not an Excalidraw drawing or a Boardwright backup.`)
  }
  if (['.md', '.markdown', '.txt'].includes(ext)) return [{ kind: 'doc', title, doc: text }]
  throw new Error(`Boardwright can't open “${name}”. It reads ${IMPORT_FORMATS}.`)
}
