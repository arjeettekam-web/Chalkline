import {
  CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, Footer, hashElementsVersion, MainMenu, newElementWith, reconcileElements, restoreElements,
  useHandleLibrary, viewportCoordsToSceneCoords,
} from '@excalidraw/excalidraw'
import type { ExcalidrawElement, OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types'
import { ArrowLeft, Braces, Check, CircleHelp, ChevronLeft, ChevronRight, CircleAlert, Download, Eye, Grid3x3, LoaderCircle, Pencil, Upload } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { openDashboard } from '../App'
import { addToLibrary, excerptOf } from '../dashboard/actions'
import { thumbnail, toDrawio, toExcalidraw, toPng, toSvg, type SceneForExport } from '../formats/export'
import { download, fileName, IMPORT_FORMATS, pickFiles } from '../formats/files'
import { readImport } from '../formats/import'
import { bounds, cloneForInsert } from '../formats/scene'
import { backupFile, restoreBackup } from '../store/backup'
import {
  broadcastContent, getAssets, getContent, getMeta, libraryAdapter, onListChange, onRemoteChange, saveContent, updateMeta,
  type FileContent, type FileMeta, type View,
} from '../store/db'
import { canvasBackground, useTheme } from '../themes'
import { Menu } from '../ui/Menu'
import { ThemePicker } from '../ui/ThemePicker'
import { toast, toastError } from '../ui/toast'
import { CodeDialog } from './CodeDialog'
import { DocEditor, DocPreview, type DocHandle } from './DocEditor'
import { mermaidToElements, seedToElements } from './mermaid'
import { combine, type BooleanOp } from '../three/boolean'
import { buildModel, defaultLayers, type Layer, type SolidProps } from '../three/model'
import { place } from '../three/resize'
import type { SolidChange } from '../three/Scene3D'
import { registerSave } from './saves'

// three.js is only downloaded when someone opens the 3D view or exports a model.
const Scene3D = lazy(() => import('../three/Scene3D'))

/** The guide page that explains each view; the help button opens the one for the view on screen. */
const GUIDE_PAGE: Record<View, string> = { doc: 'document', split: 'start', canvas: 'canvas', '3d': '3d' }

type Loaded = { meta: FileMeta; content: FileContent; assets: BinaryFileData[] }
type SaveState = 'saved' | 'saving' | { error: string }

const PREFS = 'boardwright-draw-prefs'
/** Clean lines and a plain font suit architecture diagrams better than the sketchy default. */
const DEFAULT_PREFS = { currentItemRoughness: 0, currentItemFontFamily: 6 }
const readPrefs = (): Partial<AppState> => {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') }
  } catch {
    return DEFAULT_PREFS
  }
}

function useNarrow() {
  const mq = useMemo(() => window.matchMedia('(max-width: 760px)'), [])
  const [narrow, setNarrow] = useState(mq.matches)
  useEffect(() => {
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [mq])
  return narrow
}

export default function Editor({ fileId }: { fileId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null | 'missing'>(null)
  useEffect(() => {
    let live = true
    Promise.all([getMeta(fileId), getContent(fileId), getAssets(fileId)]).then(([meta, content, assets]) => {
      if (live) setLoaded(meta && content ? { meta, content, assets } : 'missing')
    }, toastError)
    return () => {
      live = false
    }
  }, [fileId])

  if (loaded === 'missing')
    return (
      <div className="loading">
        <p>This file isn't in this browser. It may have been deleted, or the link came from another device.</p>
        <button className="btn primary" onClick={openDashboard}>
          Go to all files
        </button>
      </div>
    )
  if (!loaded) return <div className="loading">Opening…</div>
  return <Loaded {...loaded} />
}

function Loaded({ meta: initialMeta, content, assets }: Loaded) {
  const id = content.id
  const theme = useTheme()
  const narrow = useNarrow()
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [meta, setMeta] = useState(initialMeta)
  const [title, setTitle] = useState(initialMeta.title)
  const [view, setView] = useState<View>(content.view)
  const [docMode, setDocMode] = useState<'write' | 'preview'>('write')
  const [doc, setDoc] = useState(content.doc)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [codeDialog, setCodeDialog] = useState<{ code?: string; replace?: string } | null>(null)
  const [hasDrawing, setHasDrawing] = useState(content.elements.length > 0 || !!content.seed)
  const [split, setSplit] = useState(() => Number(localStorage.getItem('boardwright-split')) || 40)
  const docRef = useRef<DocHandle>(null)
  const [grid, setGrid] = useState(content.grid)
  const [sceneVersion, setSceneVersion] = useState(0)
  const [layers, setLayers] = useState<Layer[]>(() => content.layers ?? defaultLayers())
  const [optionsOpen, setOptionsOpen] = useState(() => localStorage.getItem('boardwright-options') !== 'closed')
  const toggleOptions = () =>
    setOptionsOpen((open) => {
      localStorage.setItem('boardwright-options', open ? 'closed' : 'open')
      return !open
    })

  // Everything the save loop needs, kept out of React state so typing and drawing stay cheap.
  const s = useRef({
    doc: content.doc,
    background: content.background,
    grid: content.grid,
    version: -1,
    savedAssets: new Set(assets.map((a) => a.id as string)),
    dirty: new Set<'doc' | 'scene' | 'view'>(),
    timer: 0,
    thumbTimer: 0,
    // A card without a picture (closed too fast last time) gets one on this visit.
    thumbStale: !initialMeta.thumb && content.elements.length > 0,
    saving: Promise.resolve(),
    view: content.view,
    viewport: content.viewport,
    layers: content.layers,
    dark: theme.dark,
    themeBackground: canvasBackground(theme),
    /** The theme colour the canvas currently shows; anything else is the user's own choice. */
    shownBackground: canvasBackground(theme),
    /** Latest drawing, deleted elements included. Kept here so saving still works while the canvas is closing. */
    elements: content.elements as readonly ExcalidrawElement[],
    files: Object.fromEntries(assets.map((a) => [a.id, a])) as BinaryFiles,
    clearSeed: false,
    alive: true,
  }).current
  s.view = view
  s.dark = theme.dark
  s.themeBackground = canvasBackground(theme)

  const sceneForExport = useCallback(
    (): SceneForExport => ({ elements: s.elements, files: s.files, background: s.background ?? s.themeBackground, dark: s.dark }),
    [s],
  )

  const makeThumb = useCallback(async () => {
    if (!s.thumbStale) return
    s.thumbStale = false
    const thumb = await thumbnail(sceneForExport()).catch(() => undefined)
    await updateMeta(id, { thumb, excerpt: excerptOf(s.doc) || undefined })
  }, [id, s, sceneForExport])

  const flush = useCallback(() => {
    clearTimeout(s.timer)
    if (!s.dirty.size) return s.saving
    const dirty = new Set(s.dirty)
    s.dirty.clear()
    const patch: Partial<FileContent> = { view: s.view, viewport: s.viewport, layers: s.layers }
    let newAssets: BinaryFileData[] = []
    let all: readonly ExcalidrawElement[] | undefined
    if (dirty.has('doc')) patch.doc = s.doc
    if (dirty.has('scene')) {
      all = s.elements
      patch.elements = all.filter((e) => !e.isDeleted)
      patch.background = s.background
      patch.grid = s.grid
      const used = new Set(patch.elements.map((e) => (e.type === 'image' ? e.fileId : null)))
      newAssets = Object.values(s.files).filter((f) => used.has(f.id) && !s.savedAssets.has(f.id))
      // The seed goes in the same write as the drawing made from it, so neither can be lost alone.
      if (s.clearSeed) patch.seed = undefined
    }
    const changed = dirty.has('doc') || dirty.has('scene')
    if (changed) setSaveState('saving')
    s.saving = s.saving
      .then(() => saveContent(id, patch, newAssets, changed))
      .then(
        () => {
          newAssets.forEach((a) => s.savedAssets.add(a.id))
          if (changed) {
            broadcastContent({ type: 'content', id, elements: all, assets: newAssets, doc: patch.doc })
            s.thumbStale = true
            clearTimeout(s.thumbTimer)
            s.thumbTimer = window.setTimeout(() => void makeThumb(), 1500)
          }
          if (!s.dirty.size) setSaveState('saved')
        },
        (e: unknown) => {
          dirty.forEach((d) => s.dirty.add(d))
          const quota = e instanceof DOMException && e.name === 'QuotaExceededError'
          setSaveState({ error: quota ? 'Browser storage is full. Export this file, then free some space.' : 'Could not save. Export this file to keep your changes.' })
        },
      )
    return s.saving
  }, [id, makeThumb, s])

  const touch = useCallback(
    (what: 'doc' | 'scene' | 'view') => {
      s.dirty.add(what)
      if (what !== 'view') setSaveState((st) => (typeof st === 'object' ? st : 'saving'))
      clearTimeout(s.timer)
      s.timer = window.setTimeout(() => void flush(), 400)
    },
    [flush, s],
  )

  // Save when the tab is hidden or closed, and before the app reloads for an update.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && void flush().then(makeThumb)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    const off = registerSave(flush)
    s.alive = true
    return () => {
      s.alive = false
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
      off()
      clearTimeout(s.thumbTimer)
      void flush().then(makeThumb)
    }
  }, [flush, makeThumb, s])

  // ----- canvas -----

  const initialData = useMemo<ExcalidrawInitialDataState>(
    () => ({
      elements: restoreElements(content.elements, null, { repairBindings: true }),
      appState: {
        ...readPrefs(),
        viewBackgroundColor: content.background ?? s.themeBackground,
        gridModeEnabled: content.grid,
        ...(content.viewport && {
          scrollX: content.viewport.scrollX,
          scrollY: content.viewport.scrollY,
          zoom: { value: content.viewport.zoom as AppState['zoom']['value'] },
        }),
      },
      files: Object.fromEntries(assets.map((a) => [a.id, a])) as BinaryFiles,
      scrollToContent: !content.viewport,
    }),
    // Read once; the canvas owns the drawing after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // What is already saved; any other version of the scene needs saving.
  if (s.version === -1) s.version = hashElementsVersion(initialData.elements as OrderedExcalidrawElement[])

  useHandleLibrary({ excalidrawAPI: api, adapter: libraryAdapter })

  const onChange = useCallback(
    (elements: readonly OrderedExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
      s.elements = elements
      s.files = files
      const version = hashElementsVersion(elements)
      const bg = appState.viewBackgroundColor === s.shownBackground ? null : appState.viewBackgroundColor
      if (version !== s.version || bg !== s.background || appState.gridModeEnabled !== s.grid) {
        s.version = version
        s.background = bg
        s.grid = appState.gridModeEnabled
        setGrid(s.grid)
        if (s.view === '3d') setSceneVersion(version)
        setHasDrawing(elements.some((e) => !e.isDeleted))
        touch('scene')
      }
      // Remember how the user likes to draw, for the next file.
      const prefs = Object.fromEntries(Object.entries(appState).filter(([k]) => k.startsWith('currentItem')))
      const json = JSON.stringify(prefs)
      if (json !== localStorage.getItem(PREFS)) localStorage.setItem(PREFS, json)
    },
    [s, touch],
  )

  // Reopen where the user left off; a file never looked at opens with the whole drawing in view.
  useEffect(() => {
    if (api && content.elements.length && !content.viewport) api.scrollToContent(undefined, { fitToContent: true, animate: false })
  }, [api, content.elements.length, content.viewport])

  // Follow the app theme while the file has no background of its own.
  useEffect(() => {
    if (!api || s.background !== null) return
    s.shownBackground = s.themeBackground
    if (api.getAppState().viewBackgroundColor !== s.themeBackground)
      api.updateScene({ appState: { viewBackgroundColor: s.themeBackground }, captureUpdate: CaptureUpdateAction.NEVER })
  }, [api, s, theme])

  /** Adds elements centred on a point (default: the middle of what is on screen) and selects them. */
  const insert = useCallback(
    (elements: readonly ExcalidrawElement[], files: BinaryFileData[], opts: { at?: { x: number; y: number }; topLeft?: { x: number; y: number }; customData?: Record<string, unknown>; remove?: (e: ExcalidrawElement) => boolean } = {}) => {
      if (!api || !elements.length) return
      const st = api.getAppState()
      const b = bounds(elements)
      const present = api.getSceneElements()
      const wasEmpty = !present.length
      let target = opts.topLeft
        ? { x: opts.topLeft.x + b.width / 2, y: opts.topLeft.y + b.height / 2 }
        : opts.at ?? viewportCoordsToSceneCoords({ clientX: st.offsetLeft + st.width / 2, clientY: st.offsetTop + st.height / 2 }, st)
      let moved = false
      if (!opts.topLeft && !opts.at && !wasEmpty) {
        // Don't land on top of what is already drawn: go below it instead.
        const have = bounds(present)
        const overlaps =
          Math.abs(target.x - (have.x + have.width / 2)) < (b.width + have.width) / 2 &&
          Math.abs(target.y - (have.y + have.height / 2)) < (b.height + have.height) / 2
        if (overlaps) {
          target = { x: have.x + b.width / 2, y: have.y + have.height + 80 + b.height / 2 }
          moved = true
        }
      }
      const copies = cloneForInsert(elements, target.x - b.x - b.width / 2, target.y - b.y - b.height / 2, opts.customData)
      if (files.length) api.addFiles(files)
      const existing = api.getSceneElementsIncludingDeleted().map((e) => (opts.remove?.(e) && !e.isDeleted ? newElementWith(e, { isDeleted: true }) : e))
      api.updateScene({
        elements: [...existing, ...copies],
        appState: { selectedElementIds: Object.fromEntries(copies.filter((c) => !('containerId' in c && c.containerId)).map((c) => [c.id, true as const])) },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      })
      const fits = b.width * st.zoom.value < st.width && b.height * st.zoom.value < st.height
      if (wasEmpty || !fits || moved) api.scrollToContent(copies, { fitToContent: true, animate: !wasEmpty })
    },
    [api],
  )

  // A new file from a template or an import arrives as instructions; draw them once.
  const seeded = useRef(false)
  useEffect(() => {
    if (!api || !content.seed || seeded.current) return
    seeded.current = true
    const seed = content.seed
    seedToElements(seed).then(
      ({ elements, assets }) => {
        // Closed before it was ready: the seed is still stored and is drawn on the next visit.
        if (!s.alive) return
        s.clearSeed = true
        insert(elements, assets, 'mermaid' in seed ? { customData: { code: { id: crypto.randomUUID(), source: seed.mermaid } } } : {})
        api.updateScene({ appState: { selectedElementIds: {} }, captureUpdate: CaptureUpdateAction.NEVER })
        api.history.clear()
      },
      (e) => {
        if (!s.alive) return
        // Keep what was imported, even though it could not be drawn.
        if ('mermaid' in seed) {
          const text = `${s.doc ? s.doc + '\n\n' : ''}\`\`\`mermaid\n${seed.mermaid.trim()}\n\`\`\`\n`
          s.doc = text
          setDoc(text)
          docRef.current?.set(text)
          touch('doc')
          setView('split')
        }
        void saveContent(id, { seed: undefined }, [], false).catch(() => {})
        toast(`This diagram could not be drawn: ${e instanceof Error ? e.message : e}${'mermaid' in seed ? ' Its code is in the document.' : ''}`, { kind: 'error' })
      },
    )
  }, [api, content.seed, id, insert, s, touch])

  // ----- other tabs -----

  useEffect(() => {
    const offRemote = onRemoteChange((c) => {
      if (c.type !== 'content' || c.id !== id) return
      if (c.doc !== undefined && c.doc !== s.doc) {
        s.doc = c.doc
        setDoc(c.doc)
        docRef.current?.set(c.doc)
      }
      if (c.elements && api) {
        if (c.assets?.length) {
          api.addFiles(c.assets)
          c.assets.forEach((a) => s.savedAssets.add(a.id))
        }
        const merged = reconcileElements(
          api.getSceneElementsIncludingDeleted(),
          restoreElements(c.elements, null) as unknown as Parameters<typeof reconcileElements>[1],
          api.getAppState(),
        )
        // Matching the version first keeps this from being saved and sent back.
        if (!s.dirty.has('scene')) s.version = hashElementsVersion(merged)
        api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER })
        s.elements = merged
        setSceneVersion((v) => v + 1)
        setHasDrawing(merged.some((e) => !e.isDeleted))
      }
    })
    const offList = onListChange(() =>
      void getMeta(id).then((m) => {
        if (!m) {
          toast('This file was deleted in another tab.')
          openDashboard()
        } else setMeta(m)
      }),
    )
    return () => {
      offRemote()
      offList()
    }
  }, [api, id, s])

  // ----- title, view -----

  useEffect(() => {
    document.title = `${title || 'Untitled'} – Boardwright`
  }, [title])
  // Pick up a rename from another tab, unless this tab is mid-edit.
  useEffect(() => {
    if (document.activeElement?.id !== 'file-title') setTitle(meta.title)
  }, [meta.title])
  const commitTitle = () => {
    const t = title.trim() || 'Untitled'
    setTitle(t)
    if (t !== meta.title) void updateMeta(id, { title: t }).catch(toastError)
  }

  const shownView: View = narrow && view === 'split' ? 'canvas' : view
  const flat = shownView !== '3d'
  const changeView = (v: View) => {
    setView(v)
    s.view = v
    touch('view')
  }
  // The canvas pane's width decides its layout: below 731px Excalidraw uses its own phone layout.
  const paneRef = useRef<HTMLElement>(null)
  const [paneWidth, setPaneWidth] = useState(0)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setPaneWidth(e.contentRect.width))
    ro.observe(paneRef.current!)
    return () => ro.disconnect()
  }, [])

  const docked = paneWidth >= 960 && optionsOpen
  useEffect(() => {
    if (shownView === 'doc' || shownView === '3d') return
    // The canvas only re-measures itself on a window resize, so tell it when its pane changes size.
    window.dispatchEvent(new Event('resize'))
    api?.refresh()
  }, [api, shownView, split, docked])

  // ----- import / export -----

  const importInto = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      for (const file of files) {
        try {
          for (const it of await readImport(file)) {
            if (it.kind === 'scene') insert(it.elements, it.assets, { at })
            else if (it.kind === 'seed') {
              const r = await seedToElements(it.seed)
              insert(r.elements, r.assets, { at, customData: 'mermaid' in it.seed ? { code: { id: crypto.randomUUID(), source: it.seed.mermaid } } : undefined })
            } else if (it.kind === 'doc') {
              const text = s.doc.trim() ? `${s.doc.replace(/\s+$/, '')}\n\n${it.doc}` : it.doc
              s.doc = text
              setDoc(text)
              docRef.current?.set(text)
              touch('doc')
              if (s.view === 'canvas') changeView('split')
              toast(`“${file.name}” added to the document.`)
            } else if (it.kind === 'library') {
              const n = await addToLibrary(it.items)
              await api?.updateLibrary({ libraryItems: it.items, merge: true, openLibraryMenu: true })
              toast(`${n} ${n === 1 ? 'shape' : 'shapes'} added to your library.`)
            } else {
              const r = await restoreBackup(it.backup)
              toast(`${r.ids.length} ${r.ids.length === 1 ? 'file' : 'files'} restored to All files.`)
            }
          }
        } catch (e) {
          toastError(e)
        }
      }
    },
    // changeView only touches refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, insert, s, touch],
  )

  const exportAs = async (make: (scene: SceneForExport) => Blob | Promise<Blob>, ext: string) => {
    try {
      download(await make(sceneForExport()), fileName(title, ext))
    } catch (e) {
      toastError(e)
    }
  }
  const exportModel = async (format: 'glb' | 'stl') => {
    try {
      const { toGlb, toStl } = await import('../three/export')
      const look = { dark: theme.dark, blank: theme.dark ? theme.raised : '#ffffff' }
      download(format === 'glb' ? await toGlb(s.elements, look, layers) : toStl(s.elements, look, layers), fileName(title, format))
    } catch (e) {
      toastError(e)
    }
  }

  // ----- 3D edits -----
  // Every edit made in the 3D view is an ordinary change to the drawing: it is saved,
  // reaches other tabs and can be undone like anything drawn on the canvas.

  const commit = useCallback(
    (elements: readonly ExcalidrawElement[]) => api?.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY }),
    [api],
  )
  const changeSolid = useCallback(
    (id: string, c: SolidChange) => {
      if (!api) return
      let all: readonly ExcalidrawElement[] = api.getSceneElementsIncludingDeleted()
      if (c.placement) all = place(all, id, c.placement, (e, patch) => newElementWith(e, patch))
      commit(
        all.map((e) => {
          const label = e.type === 'text' && e.containerId === id
          if (e.id !== id && !label) return e
          const patch: Record<string, unknown> = {}
          const data: Record<string, unknown> = { ...e.customData }
          const solid: SolidProps = { ...(data.solid as SolidProps) }
          if (e.id === id) {
            if (c.height !== undefined) solid.height = c.height
            if (c.lift !== undefined) solid.lift = c.lift
            if (c.auto) {
              delete solid.height
              delete solid.lift
            }
            if (c.layer !== undefined) solid.layer = c.layer
            if (c.color !== undefined) Object.assign(patch, { backgroundColor: c.color, fillStyle: 'solid' })
            // While a shape is kept off the canvas its real opacity is remembered, not shown.
            if (c.opacity !== undefined) {
              if (solid.hidden) solid.hidden = { ...solid.hidden, opacity: c.opacity }
              else patch.opacity = c.opacity
            }
          }
          // Off the canvas means see-through and locked there, so it can be neither seen nor grabbed.
          if (c.onCanvas === false && !solid.hidden) {
            solid.hidden = { opacity: e.opacity, locked: e.locked }
            Object.assign(patch, { opacity: 0, locked: true })
          } else if (c.onCanvas === true && solid.hidden) {
            Object.assign(patch, solid.hidden)
            delete solid.hidden
          }
          if (Object.keys(solid).length) data.solid = solid
          else delete data.solid
          return newElementWith(e, { ...patch, customData: data })
        }),
      )
    },
    [api, commit],
  )
  const style3d = { fillStyle: 'solid', strokeColor: '#1e1e1e', strokeWidth: 2, roughness: 0, roundness: null } as const
  /** Shapes made in 3D are ordinary canvas shapes, so they show up and can be edited there too. */
  const createSolid = useCallback(
    (kind: 'rectangle' | 'ellipse' | 'diamond', x: number, y: number, layer: string) => {
      if (!api) return null
      const [w, h] = kind === 'rectangle' ? [140, 90] : [110, 110]
      const [shape] = convertToExcalidrawElements([
        { type: kind, x: x - w / 2, y: y - h / 2, width: w, height: h, backgroundColor: '#a5d8ff', ...style3d, customData: { solid: { layer } } },
      ])
      commit([...api.getSceneElementsIncludingDeleted(), shape])
      return shape.id
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, commit],
  )
  /** A shape goes together with the text written inside it. */
  const without = (all: readonly ExcalidrawElement[], ids: string[]) =>
    all.map((e) => (!e.isDeleted && (ids.includes(e.id) || ('containerId' in e && e.containerId && ids.includes(e.containerId))) ? newElementWith(e, { isDeleted: true }) : e))
  const deleteSolids = useCallback((ids: string[]) => api && commit(without(api.getSceneElementsIncludingDeleted(), ids)), [api, commit])
  const combineSolids = useCallback(
    (aId: string, bId: string, op: BooleanOp) => {
      if (!api) return null
      const solids = buildModel(api.getSceneElements()).solids
      const a = solids.find((x) => x.id === aId), b = solids.find((x) => x.id === bId)
      const result = a && b && combine(a, b, op)
      if (!a || !b || !result) {
        toast(op === 'intersect' ? 'These two shapes do not overlap, so there is nothing to keep.' : 'Nothing would be left, so the shapes were not changed.')
        return null
      }
      // Each piece becomes a closed outline on the canvas, standing as tall as the operation leaves it.
      const made = convertToExcalidrawElements(
        result.outlines.map((outline) => {
          const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1])
          const [x, y] = outline[0]
          return {
            type: 'line' as const, x, y,
            points: [...outline, outline[0]].map(([px, py]) => [px - x, py - y]) as never,
            width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys),
            backgroundColor: a.fill ?? 'transparent', ...style3d, strokeColor: a.stroke, opacity: Math.round(a.opacity * 100),
            customData: { solid: { height: result.height, lift: result.lift, layer: a.layer } },
          }
        }),
      )
      commit([...without(api.getSceneElementsIncludingDeleted(), [aId, bId]), ...made])
      if (result.filledHoles) toast('The result had a hole right through it, which was filled in: shapes here cannot have holes yet.')
      return made.map((e) => e.id)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, commit],
  )
  const changeLayers = (next: Layer[]) => {
    setLayers(next)
    s.layers = next
    touch('view')
  }
  const noDrawing = !hasDrawing && 'The canvas is empty.'
  const noDoc = !doc.trim() && 'The document is empty.'

  const openCode = () => {
    const st = api?.getAppState()
    const picked = api?.getSceneElements().find((e) => st?.selectedElementIds[e.id] && e.customData?.code)
    setCodeDialog(picked ? { code: picked.customData!.code.source, replace: picked.customData!.code.id } : {})
  }
  const applyCode = async (code: string) => {
    const { elements, assets } = await mermaidToElements(code)
    const replace = codeDialog?.replace
    const old = replace ? api!.getSceneElements().filter((e) => e.customData?.code?.id === replace) : []
    insert(elements, assets, {
      customData: { code: { id: replace ?? crypto.randomUUID(), source: code } },
      topLeft: old.length ? bounds(old) : undefined,
      remove: replace ? (e) => e.customData?.code?.id === replace : undefined,
    })
    if (s.view === 'doc' || s.view === '3d') changeView('split')
  }

  return (
    <div className={`editor view-${shownView}`}>
      <header className="topbar">
        <button className="icon-btn" aria-label="All files" title="All files" onClick={openDashboard}>
          <ArrowLeft size={18} />
        </button>
        <input
          id="file-title"
          className="title"
          aria-label="File name"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <span className={`save-state${typeof saveState === 'object' ? ' error' : ''}`} role="status">
          {saveState === 'saved' ? (
            <>
              <Check size={14} /> Saved in this browser
            </>
          ) : saveState === 'saving' ? (
            <>
              <LoaderCircle size={14} className="spin" /> Saving…
            </>
          ) : (
            <>
              <CircleAlert size={14} /> {saveState.error}
            </>
          )}
        </span>
        <div className="grow" />
        <div className="segmented" role="group" aria-label="Layout">
          {(narrow ? (['doc', 'canvas', '3d'] as const) : (['doc', 'split', 'canvas', '3d'] as const)).map((v) => (
            <button key={v} aria-pressed={shownView === v} onClick={() => changeView(v)}>
              {v === 'doc' ? 'Document' : v === 'split' ? 'Both' : v === 'canvas' ? 'Canvas' : '3D'}
            </button>
          ))}
        </div>
        <button className="btn" onClick={openCode} title="Write a diagram as Mermaid code">
          <Braces size={16} /> <span className="wide-only">Diagram as code</span>
        </button>
        <button className="btn" onClick={() => void pickFiles().then((f) => importInto(f))} title={`Add ${IMPORT_FORMATS} to this file`}>
          <Upload size={16} /> <span className="wide-only">Import</span>
        </button>
        <Menu
          label="Export"
          button={
            <>
              <Download size={16} /> <span className="wide-only">Export</span>
            </>
          }
          items={[
            'Drawing',
            { label: 'Excalidraw', hint: '.excalidraw', disabled: noDrawing, onSelect: () => void exportAs(toExcalidraw, 'excalidraw') },
            { label: 'draw.io', hint: '.drawio', disabled: noDrawing, onSelect: () => void exportAs((sc) => toDrawio(sc, title), 'drawio') },
            { label: 'PNG image', hint: '.png', disabled: noDrawing, onSelect: () => void exportAs((sc) => toPng(sc), 'png') },
            { label: 'SVG image', hint: '.svg', disabled: noDrawing, onSelect: () => void exportAs(toSvg, 'svg') },
            '3D model',
            { label: 'glTF', hint: '.glb', disabled: noDrawing, onSelect: () => void exportModel('glb') },
            { label: 'STL', hint: '.stl', disabled: noDrawing, onSelect: () => void exportModel('stl') },
            'Document',
            { label: 'Markdown', hint: '.md', disabled: noDoc, onSelect: () => download(new Blob([s.doc], { type: 'text/markdown' }), fileName(title, 'md')) },
            null,
            {
              label: 'Whole file (backup)', hint: '.json',
              onSelect: () => void flush().then(() => backupFile(id)).then((b) => download(new Blob([JSON.stringify(b)], { type: 'application/json' }), fileName(title, 'boardwright.json')), toastError),
            },
          ]}
        />
        <a className="icon-btn" href={`./docs/#/${GUIDE_PAGE[shownView]}`} target="_blank" rel="noopener" aria-label="Help and guide" title="Help and guide">
          <CircleHelp size={17} />
        </a>
        <ThemePicker />
      </header>

      {meta.trashedAt && (
        <div className="banner">
          This file is in the trash.
          <button className="btn small" onClick={() => void updateMeta(id, { trashedAt: null }).catch(toastError)}>
            Restore
          </button>
        </div>
      )}

      <div className="panes" style={{ '--split': `${split}%` } as React.CSSProperties}>
        <section className="doc-pane" aria-label="Document" hidden={shownView === 'canvas' || !flat}>
          <div className="doc-bar">
            <div className="segmented small" role="group" aria-label="Document mode">
              <button aria-pressed={docMode === 'write'} onClick={() => setDocMode('write')}>
                <Pencil size={13} /> Write
              </button>
              <button aria-pressed={docMode === 'preview'} onClick={() => setDocMode('preview')}>
                <Eye size={13} /> Preview
              </button>
            </div>
            <span className="note">Markdown</span>
          </div>
          <div hidden={docMode !== 'write'} className="doc-scroll">
            <DocEditor
              ref={docRef}
              initial={content.doc}
              onChange={(text) => {
                s.doc = text
                setDoc(text)
                touch('doc')
              }}
            />
          </div>
          {docMode === 'preview' && (
            <div className="doc-scroll">
              <DocPreview text={doc} />
            </div>
          )}
        </section>
        {shownView === 'split' && (
          <div
            className="splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize document and canvas"
            aria-valuenow={Math.round(split)}
            tabIndex={0}
            onKeyDown={(e) => {
              const d = e.key === 'ArrowLeft' ? -2 : e.key === 'ArrowRight' ? 2 : 0
              if (d) setSplit((v) => Math.min(75, Math.max(20, v + d)))
            }}
            onPointerDown={(e) => {
              const el = e.currentTarget
              const box = el.parentElement!.getBoundingClientRect()
              el.setPointerCapture(e.pointerId)
              const move = (m: PointerEvent) => setSplit(Math.min(75, Math.max(20, ((m.clientX - box.left) / box.width) * 100)))
              const up = () => {
                el.removeEventListener('pointermove', move)
                el.removeEventListener('pointerup', up)
              }
              el.addEventListener('pointermove', move)
              el.addEventListener('pointerup', up)
            }}
            onLostPointerCapture={() => localStorage.setItem('boardwright-split', String(Math.round(split)))}
          />
        )}
        <section
          ref={paneRef}
          className={`canvas-pane${paneWidth >= 731 ? ' desk' : ''}${docked ? ' docked' : ''}${optionsOpen ? '' : ' options-closed'}`}
          // A soft light follows the pointer across the canvas (see .excalidraw::after).
          onPointerMove={(e) => {
            const pane = e.currentTarget
            const box = pane.getBoundingClientRect()
            pane.style.setProperty('--mx', `${e.clientX - box.left}px`)
            pane.style.setProperty('--my', `${e.clientY - box.top}px`)
            pane.dataset.glow = 'on'
          }}
          onPointerLeave={(e) => delete e.currentTarget.dataset.glow}
          aria-label="Canvas"
          hidden={shownView === 'doc' || !flat}
          // The canvas's own "zoom to fit" leaves room for a toolbar across the top. Ours runs down
          // the side, so it would shrink everything into a strip: do the fitting here instead.
          onKeyDownCapture={(e) => {
            if (!api || !e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || (e.code !== 'Digit1' && e.code !== 'Digit2')) return
            if ((e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return
            const chosen = api.getSceneElements().filter((el) => api.getAppState().selectedElementIds[el.id])
            // Shift+1 fits everything; Shift+2 fits the selection.
            if (e.code === 'Digit2' && !chosen.length) return
            e.preventDefault()
            e.stopPropagation()
            api.scrollToContent(e.code === 'Digit2' ? chosen : undefined, { fitToContent: true, animate: true })
          }}
          onDropCapture={(e) => {
            // Handle dropped files here so a dropped drawing is added, never swapped in.
            if (!e.dataTransfer.files.length || !api) return
            e.preventDefault()
            e.stopPropagation()
            void importInto([...e.dataTransfer.files], viewportCoordsToSceneCoords({ clientX: e.clientX, clientY: e.clientY }, api.getAppState()))
          }}
        >
          <div className="canvas-host">
          <Excalidraw
            excalidrawAPI={setApi}
            initialData={initialData}
            onChange={onChange}
            onScrollChange={(scrollX, scrollY, zoom) => {
              const v = s.viewport
              if (v && v.scrollX === scrollX && v.scrollY === scrollY && v.zoom === zoom.value) return
              s.viewport = { scrollX, scrollY, zoom: zoom.value }
              touch('view')
            }}
            theme={theme.dark ? 'dark' : 'light'}
            autoFocus={content.view !== 'doc'}
            UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false, export: false } }}
          >
            <MainMenu>
              <MainMenu.DefaultItems.SaveAsImage />
              <MainMenu.DefaultItems.SearchMenu />
              <MainMenu.DefaultItems.Help />
              <MainMenu.ItemLink href="./docs/">User guide</MainMenu.ItemLink>
              <MainMenu.DefaultItems.ClearCanvas />
              <MainMenu.Separator />
              <MainMenu.DefaultItems.ChangeCanvasBackground />
            </MainMenu>
            <Footer>
              <button
                className="canvas-toggle"
                aria-pressed={grid}
                title="Show a grid and snap shapes to it (Ctrl+')"
                onClick={() => api?.updateScene({ appState: { gridModeEnabled: !grid }, captureUpdate: CaptureUpdateAction.NEVER })}
              >
                <Grid3x3 size={16} /> Grid
              </button>
            </Footer>
          </Excalidraw>
          </div>
          {/* The canvas draws its style options over this pane; the note shows when there are none. */}
          {paneWidth >= 731 && (
            <button
              className="dock-handle"
              aria-expanded={optionsOpen}
              aria-label={optionsOpen ? 'Hide style options' : 'Show style options'}
              title={optionsOpen ? 'Hide style options' : 'Show style options'}
              onClick={toggleOptions}
            >
              {optionsOpen ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            </button>
          )}
          <aside className="style-dock" aria-hidden>
            <p>Pick a tool or select a shape to change its colours, lines and text.</p>
          </aside>
        </section>
      </div>

      {!flat && (
        <Suspense fallback={<div className="loading">Loading 3D…</div>}>
          <Scene3D
            getElements={() => s.elements}
            version={sceneVersion}
            theme={theme}
            layers={layers}
            onLayers={changeLayers}
            onChange={changeSolid}
            onCreate={createSolid}
            onDelete={deleteSolids}
            onCombine={combineSolids}
          />
        </Suspense>
      )}

      {codeDialog && <CodeDialog initial={codeDialog.code} onClose={() => setCodeDialog(null)} onApply={applyCode} />}
    </div>
  )
}
