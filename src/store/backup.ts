import type { BinaryFileData, LibraryItems } from '@excalidraw/excalidraw/types'
import {
  createFile, getAssets, getContent, getKv, getMeta, listFiles, listFolders, putFolder, setKv,
  type FileContent, type FileMeta, type Folder,
} from './db'

interface BackupFile {
  meta: Omit<FileMeta, 'thumb'>
  content: FileContent
  assets: BinaryFileData[]
}

export interface Backup {
  type: 'boardwright'
  version: 1
  exportedAt: number
  folders: Folder[]
  files: BackupFile[]
  library?: LibraryItems
}

async function pack(id: string): Promise<BackupFile> {
  const [meta, content, assets] = await Promise.all([getMeta(id), getContent(id), getAssets(id)])
  if (!meta || !content) throw new Error('That file no longer exists.')
  const { thumb: _thumb, ...rest } = meta
  return { meta: rest, content, assets }
}

export async function backupFile(id: string): Promise<Backup> {
  return { type: 'boardwright', version: 1, exportedAt: Date.now(), folders: [], files: [await pack(id)] }
}

export async function backupAll(): Promise<Backup> {
  const files = []
  for (const f of await listFiles()) files.push(await pack(f.id))
  return {
    type: 'boardwright',
    version: 1,
    exportedAt: Date.now(),
    folders: await listFolders(),
    files,
    library: await getKv<LibraryItems>('library'),
  }
}

export const isBackup = (x: unknown): x is Backup =>
  // 'chalkline' is the app's earlier name; its backups are the same format.
  !!x && typeof x === 'object' && ['boardwright', 'chalkline'].includes((x as Backup).type) && Array.isArray((x as Backup).files)

/** Only ever adds: files already here are skipped if unchanged, else restored as a copy. */
export async function restoreBackup(b: Backup): Promise<{ ids: string[]; skipped: number }> {
  if (b.version !== 1) throw new Error('This backup was made by a newer version of Boardwright.')
  const existing = await listFolders()
  const folderIds = new Map<string, string>()
  for (const f of b.folders ?? []) {
    const same = existing.find((e) => e.id === f.id || e.name === f.name)
    if (!same) await putFolder(f)
    folderIds.set(f.id, same?.id ?? f.id)
  }
  const known = new Map((await listFiles()).map((f) => [`${f.createdAt}`, f]))
  const ids: string[] = []
  let skipped = 0
  for (const { meta, content, assets } of b.files) {
    const twin = known.get(`${meta.createdAt}`)
    if (twin && twin.updatedAt === meta.updatedAt) {
      skipped++
      continue
    }
    const { id: _id, ...rest } = meta
    ids.push(
      await createFile({
        ...rest,
        title: twin ? `${meta.title} (restored)` : meta.title,
        folderId: (meta.folderId && folderIds.get(meta.folderId)) ?? null,
        content,
        assets,
      }),
    )
  }
  if (b.library?.length && !(await getKv<LibraryItems>('library'))?.length) await setKv('library', b.library)
  return { ids, skipped }
}
