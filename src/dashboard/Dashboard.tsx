import {
  ArrowRightLeft, Boxes, ChartGantt, ClipboardList, Database, FileCode, Grid2x2, Network, RefreshCcwDot, Scale, Workflow,
  type LucideIcon,
} from 'lucide-react'
import {
  Copy, Download, FileText, Folder as FolderIcon, FolderInput, FolderPlus, Files, MoreHorizontal, Pencil, Plus, RotateCcw,
  CircleHelp, Search, Star, Trash2, Upload, WifiOff,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { openFile } from '../App'
import { download, fileName, IMPORT_FORMATS, pickFiles } from '../formats/files'
import { backupAll, backupFile } from '../store/backup'
import {
  deleteFolder, deleteForever, duplicateFile, listFiles, listFolders, newId, onListChange, putFolder, updateMeta,
  type FileMeta, type Folder,
} from '../store/db'
import { TEMPLATES } from '../templates'
import { confirmDialog, promptDialog } from '../ui/dialog'
import { Menu } from '../ui/Menu'
import { ThemePicker } from '../ui/ThemePicker'
import { toast, toastError } from '../ui/toast'
import { createFromTemplate, importAsNewFiles } from './actions'

/** An icon and a colour per template, so each can be found at a glance. */
const TEMPLATE_ART: Record<string, [LucideIcon, string]> = {
  architecture: [Network, '#3b82f6'],
  flowchart: [Workflow, '#8b5cf6'],
  sequence: [ArrowRightLeft, '#0ea5a4'],
  erd: [Database, '#e0872b'],
  state: [RefreshCcwDot, '#d9508a'],
  class: [Boxes, '#6366f1'],
  roadmap: [ChartGantt, '#2f9e5b'],
  quadrant: [Grid2x2, '#dc5a4a'],
  prd: [ClipboardList, '#0d9bc4'],
  'design-doc': [FileCode, '#7c6cf0'],
  adr: [Scale, '#b5892a'],
}

type Section = { type: 'all' | 'starred' | 'trash' } | { type: 'folder'; id: string }

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  if (m < 60 * 24) return `${Math.round(m / 60)} h ago`
  if (m < 60 * 24 * 7) return `${Math.round(m / 1440)} d ago`
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

function useLibrary() {
  const [files, setFiles] = useState<FileMeta[] | null>(null)
  const [folders, setFolders] = useState<Folder[]>([])
  useEffect(() => {
    let live = true
    const load = () =>
      Promise.all([listFiles(), listFolders()]).then(([f, d]) => {
        if (!live) return
        setFiles(f)
        setFolders(d.sort((a, b) => a.name.localeCompare(b.name)))
      }, toastError)
    load()
    const off = onListChange(load)
    return () => {
      live = false
      off()
    }
  }, [])
  return { files, folders }
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', on)
    }
  }, [])
  return online
}

function Thumb({ file }: { file: FileMeta }) {
  // Made and released by the same effect, so the address in use is never one that was already released.
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file.thumb) return setUrl(null)
    const made = URL.createObjectURL(file.thumb)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file.thumb])
  if (url) return <img className="thumb-img" src={url} alt="" />
  if (file.excerpt) return <p className="thumb-text">{file.excerpt}</p>
  return <FileText className="thumb-empty" size={28} strokeWidth={1.5} />
}

/** Introduces the app to first-time visitors, and to search engines, which always arrive with no files. */
function About() {
  return (
    <section className="about" aria-labelledby="about-title">
      <h2 id="about-title">A free online whiteboard and diagram tool</h2>
      <p>
        Boardwright puts a whiteboard, a Markdown document and a 3D view in one file. It is open source, needs no login, and keeps
        everything in your browser.
      </p>
      <ul>
        {ABOUT.map(([page, title, text]) => (
          <li key={page}>
            <h3>
              <a href={`./docs/${page}/`}>{title}</a>
            </h3>
            <p>{text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
const ABOUT = [
  ['canvas', 'Online whiteboard', 'Draw architecture diagrams, flowcharts and wireframes on an infinite canvas with arrows that stay attached.'],
  ['diagram-as-code', 'Diagram as code', 'Write Mermaid for sequence, ER, class and state diagrams and get shapes you can edit.'],
  ['document', 'Docs beside diagrams', 'Keep the PRD, design doc or decision record in Markdown next to its diagram.'],
  ['3d', '2D to 3D', 'Stand a drawing up as a 3D model and export it as glTF or STL.'],
  ['import-export', 'draw.io and Excalidraw files', 'Open and save both, plus PNG, SVG and Markdown.'],
  ['data', 'Private and offline', 'No account and no uploads. It keeps working without a connection.'],
]

export function Dashboard() {
  const { files, folders } = useLibrary()
  const [section, setSection] = useState<Section>({ type: 'all' })
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'updated' | 'title'>('updated')
  const [dragging, setDragging] = useState(false)
  const online = useOnline()

  useEffect(() => {
    document.title = 'Boardwright – Free Online Whiteboard & Diagram Tool'
  }, [])
  // A folder deleted in another tab should not leave us looking at nothing.
  const seenFolders = useRef(new Set<string>())
  useEffect(() => {
    if (section.type === 'folder' && seenFolders.current.has(section.id) && !folders.some((f) => f.id === section.id)) setSection({ type: 'all' })
    folders.forEach((f) => seenFolders.current.add(f.id))
  }, [folders, section])

  const folderId = section.type === 'folder' ? section.id : null
  const trash = section.type === 'trash'
  const counts = useMemo(() => {
    const live = files?.filter((f) => !f.trashedAt) ?? []
    return {
      all: live.length,
      starred: live.filter((f) => f.starred).length,
      trash: (files?.length ?? 0) - live.length,
      folder: (id: string) => live.filter((f) => f.folderId === id).length,
    }
  }, [files])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (files ?? [])
      .filter((f) => (trash ? f.trashedAt : !f.trashedAt))
      .filter((f) => section.type !== 'starred' || f.starred)
      .filter((f) => section.type !== 'folder' || f.folderId === section.id)
      .filter((f) => !q || f.title.toLowerCase().includes(q) || f.excerpt?.toLowerCase().includes(q))
      .sort((a, b) => (sort === 'title' ? a.title.localeCompare(b.title) : b.updatedAt - a.updatedAt))
  }, [files, query, section, sort, trash])

  const run = (p: Promise<unknown>) => void p.catch(toastError)

  const create = (t: (typeof TEMPLATES)[number] | null) => run(createFromTemplate(t, folderId).then(openFile))

  const importFiles = async (list: File[]) => {
    if (!list.length) return
    const ids = await importAsNewFiles(list, folderId)
    if (ids.length === 1) openFile(ids[0])
  }

  const newFolder = async () => {
    const name = await promptDialog({ title: 'New folder', label: 'Name', confirm: 'Create folder' })
    if (!name) return
    const id = newId()
    await putFolder({ id, name, createdAt: Date.now() })
    setSection({ type: 'folder', id })
  }

  const trashFile = async (f: FileMeta) => {
    await updateMeta(f.id, { trashedAt: Date.now() })
    toast(`“${f.title}” moved to trash.`, { action: { label: 'Undo', run: () => run(updateMeta(f.id, { trashedAt: null })) } })
  }

  const fileMenu = (f: FileMeta) =>
    f.trashedAt
      ? [
          { label: 'Restore', icon: <RotateCcw size={15} />, onSelect: () => run(updateMeta(f.id, { trashedAt: null })) },
          {
            label: 'Delete forever', icon: <Trash2 size={15} />, danger: true,
            onSelect: async () => {
              if (await confirmDialog({ title: `Delete “${f.title}” forever?`, body: 'This removes the file from this browser. It cannot be undone.', confirm: 'Delete forever', danger: true }))
                run(deleteForever([f.id]))
            },
          },
        ]
      : [
          {
            label: 'Rename', icon: <Pencil size={15} />,
            onSelect: async () => {
              const title = await promptDialog({ title: 'Rename file', label: 'Name', initial: f.title, confirm: 'Rename' })
              if (title) run(updateMeta(f.id, { title }))
            },
          },
          { label: 'Duplicate', icon: <Copy size={15} />, onSelect: () => run(duplicateFile(f.id)) },
          {
            label: 'Download backup', icon: <Download size={15} />,
            onSelect: () => run(backupFile(f.id).then((b) => download(new Blob([JSON.stringify(b)], { type: 'application/json' }), fileName(f.title, 'boardwright.json')))),
          },
          ...(folders.length ? ['Move to', ...(f.folderId ? [{ label: 'No folder', icon: <FolderInput size={15} />, onSelect: () => run(updateMeta(f.id, { folderId: null })) }] : []),
            ...folders.filter((d) => d.id !== f.folderId).map((d) => ({ label: d.name, icon: <FolderIcon size={15} />, onSelect: () => run(updateMeta(f.id, { folderId: d.id })) }))] : []),
          null,
          { label: 'Move to trash', icon: <Trash2 size={15} />, onSelect: () => run(trashFile(f)) },
        ]

  const heading =
    section.type === 'all' ? 'All files' : section.type === 'starred' ? 'Starred' : trash ? 'Trash' : folders.find((f) => f.id === folderId)?.name ?? ''
  const nav = (s: Section, label: string, icon: React.ReactNode, count: number) => {
    const active = s.type === section.type && (s.type !== 'folder' || (section.type === 'folder' && s.id === section.id))
    return (
      <button className={`nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => setSection(s)}>
        {icon}
        <span>{label}</span>
        <span className="count">{count || ''}</span>
      </button>
    )
  }

  return (
    <div
      className="dash"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        run(importFiles([...e.dataTransfer.files]))
      }}
    >
      <aside className="side">
        <div className="brand">
          <img src="./icon.svg" alt="" width={24} height={24} />
          <span>Boardwright</span>
        </div>
        <button className="btn primary" onClick={() => create(null)}>
          <Plus size={16} /> New file
        </button>
        <button className="btn" onClick={() => run(pickFiles().then(importFiles))} title={`Opens ${IMPORT_FORMATS}`}>
          <Upload size={16} /> Import
        </button>
        <nav aria-label="Files">
          {nav({ type: 'all' }, 'All files', <Files size={16} />, counts.all)}
          {nav({ type: 'starred' }, 'Starred', <Star size={16} />, counts.starred)}
          {nav({ type: 'trash' }, 'Trash', <Trash2 size={16} />, counts.trash)}
          <div className="nav-heading">
            <span>Folders</span>
            <button className="icon-btn" aria-label="New folder" title="New folder" onClick={() => run(newFolder())}>
              <FolderPlus size={15} />
            </button>
          </div>
          {folders.map((d) => (
            <div className="nav-row" key={d.id}>
              {nav({ type: 'folder', id: d.id }, d.name, <FolderIcon size={16} />, counts.folder(d.id))}
              <Menu
                label={`Folder ${d.name}`}
                className="icon-btn"
                button={<MoreHorizontal size={15} />}
                items={[
                  {
                    label: 'Rename', icon: <Pencil size={15} />,
                    onSelect: async () => {
                      const name = await promptDialog({ title: 'Rename folder', label: 'Name', initial: d.name, confirm: 'Rename' })
                      if (name) run(putFolder({ ...d, name }))
                    },
                  },
                  {
                    label: 'Delete folder', icon: <Trash2 size={15} />, danger: true,
                    onSelect: async () => {
                      const n = counts.folder(d.id)
                      if (!n || (await confirmDialog({ title: `Delete folder “${d.name}”?`, body: `Its ${n === 1 ? 'file stays' : `${n} files stay`} in All files.`, confirm: 'Delete folder', danger: true })))
                        run(deleteFolder(d.id))
                    },
                  },
                ]}
              />
            </div>
          ))}
        </nav>
        <div className="side-foot">
          {!online && (
            <p className="offline">
              <WifiOff size={14} /> Offline. Everything still works.
            </p>
          )}
          <p className="note">Files live in this browser only. Download a backup to keep a copy.</p>
          <button
            className="btn ghost"
            disabled={!files?.length}
            onClick={() => run(backupAll().then((b) => download(new Blob([JSON.stringify(b)], { type: 'application/json' }), fileName(`boardwright-backup-${new Date().toISOString().slice(0, 10)}`, 'boardwright.json'))))}
          >
            <Download size={16} /> Back up everything
          </button>
          <a className="btn ghost" href="./docs/" target="_blank" rel="noopener">
            <CircleHelp size={16} /> Help and guide
          </a>
          <ThemePicker withLabel />
        </div>
      </aside>

      <main className="dash-main">
        <header className="dash-head">
          <h1>{heading}</h1>
          <label className="search">
            <Search size={15} />
            <input type="search" placeholder="Search files" aria-label="Search files" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as 'updated' | 'title')}>
            <option value="updated">Last edited</option>
            <option value="title">Name</option>
          </select>
          {trash && counts.trash > 0 && (
            <button
              className="btn danger"
              onClick={async () => {
                if (await confirmDialog({ title: 'Empty the trash?', body: `${counts.trash === 1 ? '1 file' : `${counts.trash} files`} will be removed from this browser. This cannot be undone.`, confirm: 'Empty trash', danger: true }))
                  run(deleteForever(files!.filter((f) => f.trashedAt).map((f) => f.id)))
              }}
            >
              Empty trash
            </button>
          )}
        </header>

        {!trash && section.type !== 'starred' && !query && (
          <section className="templates" aria-label="Start from a template">
            <button className="template blank" onClick={() => create(null)}>
              <span className="template-icon">
                <Plus size={17} />
              </span>
              <b>Blank</b>
              <span>Canvas and document</span>
            </button>
            {TEMPLATES.map((t) => {
              const [Icon, hue] = TEMPLATE_ART[t.id] ?? [FileText, '#64748b']
              return (
                <button className="template" key={t.id} style={{ '--hue': hue } as React.CSSProperties} onClick={() => create(t)}>
                  <Icon className="template-art" size={76} strokeWidth={1.25} aria-hidden />
                  <span className="template-icon">
                    <Icon size={17} aria-hidden />
                  </span>
                  <b>{t.name}</b>
                  <span>{t.hint}</span>
                </button>
              )
            })}
          </section>
        )}

        {files && shown.length === 0 ? (
          <div className="empty">
            {query ? (
              <p>No files match “{query}”.</p>
            ) : trash ? (
              <p>Trash is empty.</p>
            ) : section.type === 'starred' ? (
              <p>Star a file to find it here.</p>
            ) : (
              <>
                <p>{section.type === 'folder' ? 'This folder is empty.' : 'No files yet.'}</p>
                <p className="note">Start from a template above, or drop a file here to import it.</p>
              </>
            )}
          </div>
        ) : (
          <ul className="grid">
            {shown.map((f) => (
              <li key={f.id} className="card">
                <button
                  className="card-open"
                  aria-label={trash ? `${f.title} (in trash)` : `Open ${f.title}`}
                  disabled={trash}
                  onClick={() => openFile(f.id)}
                >
                  <div className="thumb">
                    <Thumb file={f} />
                  </div>
                </button>
                <div className="card-foot">
                  <div className="card-text">
                    <b title={f.title}>{f.title}</b>
                    <span>
                      {trash ? `Trashed ${ago(f.trashedAt!)}` : `Edited ${ago(f.updatedAt)}`}
                      {section.type !== 'folder' && f.folderId && folders.find((d) => d.id === f.folderId) && ` · ${folders.find((d) => d.id === f.folderId)!.name}`}
                    </span>
                  </div>
                  {!trash && (
                    <button
                      className={`icon-btn star${f.starred ? ' on' : ''}`}
                      aria-pressed={f.starred}
                      aria-label={f.starred ? `Unstar ${f.title}` : `Star ${f.title}`}
                      onClick={() => run(updateMeta(f.id, { starred: !f.starred }))}
                    >
                      <Star size={15} fill={f.starred ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  <Menu label={`Actions for ${f.title}`} className="icon-btn" button={<MoreHorizontal size={16} />} items={fileMenu(f)} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {files?.length === 0 && section.type === 'all' && !query && <About />}
      </main>
      {dragging && <div className="drop-hint">Drop to import</div>}
    </div>
  )
}
