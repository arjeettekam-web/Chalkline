import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { BinaryFileData, LibraryItems } from '@excalidraw/excalidraw/types'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'
import type { Layer } from '../three/model'

export type View = 'doc' | 'split' | 'canvas' | '3d'

/** Small record for the dashboard, stored apart from the content so listing files stays fast. */
export interface FileMeta {
  id: string
  title: string
  folderId: string | null
  starred: boolean
  trashedAt: number | null
  createdAt: number
  updatedAt: number
  thumb?: Blob
  /** Start of the document, for cards without a drawing and for search. */
  excerpt?: string
}

/**
 * Drawing instructions that become elements the first time a file is opened.
 * Converting needs the canvas fonts (to measure text), which only the editor loads.
 */
export type Seed =
  | { mermaid: string }
  | { skeleton: ExcalidrawElementSkeleton[]; assets?: BinaryFileData[] }

export interface FileContent {
  id: string
  doc: string
  elements: readonly ExcalidrawElement[]
  /** null: follow the app theme's canvas colour. */
  background: string | null
  grid: boolean
  view: View
  /** Where the canvas was last looking, so the file reopens at the same spot. */
  viewport?: { scrollX: number; scrollY: number; zoom: number }
  /** Layers of the 3D model. Missing: one layer, switched on. */
  layers?: Layer[]
  seed?: Seed
}

export interface Folder {
  id: string
  name: string
  createdAt: number
}

export interface Asset {
  key: string
  fileId: string
  data: BinaryFileData
}

interface Schema extends DBSchema {
  files: { key: string; value: FileMeta }
  contents: { key: string; value: FileContent }
  assets: { key: string; value: Asset; indexes: { fileId: string } }
  folders: { key: string; value: Folder }
  kv: { key: string; value: unknown }
}

/** The app's name before it was renamed. Files saved under it are carried over once. */
const OLD_NAME = 'chalkline'
const STORES = ['files', 'contents', 'assets', 'folders', 'kv'] as const

async function adoptOldDatabase(d: IDBPDatabase<Schema>) {
  const names = (await indexedDB.databases?.().catch(() => []))?.map((x) => x.name) ?? []
  if (!names.includes(OLD_NAME)) return
  const old = await openDB(OLD_NAME)
  try {
    if ((await d.count('files')) === 0) {
      for (const store of STORES) {
        if (!old.objectStoreNames.contains(store)) continue
        const [keys, values] = await Promise.all([old.getAllKeys(store), old.getAll(store)])
        const tx = d.transaction(store, 'readwrite')
        // Only "kv" keeps its keys outside the stored value.
        values.forEach((v, i) => void (store === 'kv' ? tx.store.put(v, keys[i] as string) : tx.store.put(v)))
        await tx.done
      }
    }
  } finally {
    old.close()
  }
  await deleteDB(OLD_NAME)
}

const db = openDB<Schema>('boardwright', 1, {
  upgrade(d) {
    d.createObjectStore('files', { keyPath: 'id' })
    d.createObjectStore('contents', { keyPath: 'id' })
    d.createObjectStore('assets', { keyPath: 'key' }).createIndex('fileId', 'fileId')
    d.createObjectStore('folders', { keyPath: 'id' })
    d.createObjectStore('kv')
  },
}).then(async (d) => {
  // If carrying over fails, the old data stays where it is for the next visit.
  await adoptOldDatabase(d).catch(() => {})
  return d
})

export const newId = () => crypto.randomUUID()

// --- change notifications, within this tab and between tabs ---

export type Change =
  | { type: 'list' }
  | {
      type: 'content'
      id: string
      /** Includes deleted elements, so that deletions merge too. */
      elements?: readonly ExcalidrawElement[]
      assets?: BinaryFileData[]
      doc?: string
    }

const channel = new BroadcastChannel('boardwright')
const listListeners = new Set<() => void>()
const remoteListeners = new Set<(c: Change) => void>()

channel.onmessage = (e: MessageEvent<Change>) => {
  if (e.data.type === 'list') listListeners.forEach((l) => l())
  remoteListeners.forEach((l) => l(e.data))
}

function listChanged() {
  listListeners.forEach((l) => l())
  channel.postMessage({ type: 'list' } satisfies Change)
}

export function onListChange(l: () => void) {
  listListeners.add(l)
  return () => void listListeners.delete(l)
}

/** Changes made in other tabs only. */
export function onRemoteChange(l: (c: Change) => void) {
  remoteListeners.add(l)
  return () => void remoteListeners.delete(l)
}

export const broadcastContent = (c: Extract<Change, { type: 'content' }>) => channel.postMessage(c)

// --- files ---

export const listFiles = async () => (await db).getAll('files')
export const listFolders = async () => (await db).getAll('folders')
export const getMeta = async (id: string) => (await db).get('files', id)
export const getContent = async (id: string) => (await db).get('contents', id)
export const getAssets = async (fileId: string) =>
  (await (await db).getAllFromIndex('assets', 'fileId', fileId)).map((a) => a.data)

export const emptyContent = (): Omit<FileContent, 'id'> => ({
  doc: '',
  elements: [],
  background: null,
  grid: false,
  view: 'split',
})

export async function createFile(
  init: Partial<Omit<FileMeta, 'id'>> & {
    content?: Partial<Omit<FileContent, 'id'>>
    assets?: BinaryFileData[]
  } = {},
): Promise<string> {
  const { content, assets = [], ...meta } = init
  const id = newId()
  const now = Date.now()
  const tx = (await db).transaction(['files', 'contents', 'assets'], 'readwrite')
  tx.objectStore('files').put({
    title: 'Untitled',
    folderId: null,
    starred: false,
    trashedAt: null,
    createdAt: now,
    updatedAt: now,
    ...meta,
    id,
  })
  tx.objectStore('contents').put({ ...emptyContent(), ...content, id })
  for (const data of assets) tx.objectStore('assets').put({ key: `${id}/${data.id}`, fileId: id, data })
  await tx.done
  listChanged()
  // Ask the browser not to evict our data under storage pressure.
  void navigator.storage?.persist?.()
  return id
}

export async function updateMeta(id: string, patch: Partial<FileMeta>) {
  const tx = (await db).transaction('files', 'readwrite')
  const cur = await tx.store.get(id)
  if (cur) tx.store.put({ ...cur, ...patch, id })
  await tx.done
  listChanged()
}

/** Does nothing when the file no longer exists (deleted in another tab). */
export async function saveContent(
  id: string,
  patch: Partial<Omit<FileContent, 'id'>>,
  assets: BinaryFileData[] = [],
  touch = true,
) {
  const tx = (await db).transaction(['files', 'contents', 'assets'], 'readwrite')
  const [meta, cur] = await Promise.all([
    tx.objectStore('files').get(id),
    tx.objectStore('contents').get(id),
  ])
  if (meta && cur) {
    tx.objectStore('contents').put({ ...cur, ...patch, id })
    if (touch) tx.objectStore('files').put({ ...meta, updatedAt: Date.now() })
    for (const data of assets) tx.objectStore('assets').put({ key: `${id}/${data.id}`, fileId: id, data })
  }
  await tx.done
  if (touch) listChanged()
}

export async function duplicateFile(id: string) {
  const [meta, content, assets] = await Promise.all([getMeta(id), getContent(id), getAssets(id)])
  if (!meta || !content) throw new Error('That file no longer exists.')
  return createFile({
    title: `${meta.title} copy`,
    folderId: meta.folderId,
    thumb: meta.thumb,
    excerpt: meta.excerpt,
    content,
    assets,
  })
}

export async function deleteForever(ids: string[]) {
  const tx = (await db).transaction(['files', 'contents', 'assets'], 'readwrite')
  for (const id of ids) {
    tx.objectStore('files').delete(id)
    tx.objectStore('contents').delete(id)
    for (const key of await tx.objectStore('assets').index('fileId').getAllKeys(id))
      tx.objectStore('assets').delete(key)
  }
  await tx.done
  listChanged()
}

// --- folders ---

export async function putFolder(folder: Folder) {
  await (await db).put('folders', folder)
  listChanged()
}

/** Files inside move back to the top level. */
export async function deleteFolder(id: string) {
  const tx = (await db).transaction(['files', 'folders'], 'readwrite')
  tx.objectStore('folders').delete(id)
  for (const f of await tx.objectStore('files').getAll())
    if (f.folderId === id) tx.objectStore('files').put({ ...f, folderId: null })
  await tx.done
  listChanged()
}

// --- misc ---

export const getKv = async <T>(key: string) => (await (await db).get('kv', key)) as T | undefined
export const setKv = async (key: string, value: unknown) => void (await (await db).put('kv', value, key))

export const libraryAdapter = {
  load: async () => {
    const libraryItems = await getKv<LibraryItems>('library')
    return libraryItems ? { libraryItems } : null
  },
  save: ({ libraryItems }: { libraryItems: LibraryItems }) => setKv('library', libraryItems),
}
