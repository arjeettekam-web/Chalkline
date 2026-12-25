import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { Box, Circle, Diamond, Eye, EyeOff, MousePointer2, Plus, RotateCcw, ScanEye, Square, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { loadCanvasFonts } from '../editor/mermaid'
import type { Theme } from '../themes'
import { promptDialog } from '../ui/dialog'
import type { BooleanOp } from './boolean'
import { buildGroup, dispose } from './build'
import { BASE_LAYER, buildModel, MAX_HEIGHT, type Layer, type Solid } from './model'
import { MIN_SIDE, type Placement } from './resize'

export type NewKind = 'rectangle' | 'ellipse' | 'diamond'

/** An edit to one solid. Everything is optional; only what is given changes. */
export interface SolidChange {
  placement?: Placement
  height?: number
  lift?: number
  /** Forget the height and lift set by hand. */
  auto?: true
  /** 0 to 100. */
  opacity?: number
  color?: string
  layer?: string
  onCanvas?: boolean
}

type Mode = 'solid' | 'wire' | 'xray'
type Grip = 'top' | 'left' | 'right' | 'back' | 'front' | 'turn'
const GRIPS: readonly Grip[] = ['top', 'left', 'right', 'back', 'front', 'turn']
const GRIP_LABEL: Record<Grip, string> = {
  top: 'Drag to change the height',
  left: 'Drag the left side',
  right: 'Drag the right side',
  back: 'Drag the back side',
  front: 'Drag the front side',
  turn: 'Drag to turn (hold Shift for 15° steps)',
}
const TOOLS = [
  { id: 'select', label: 'Select and move', Icon: MousePointer2 },
  { id: 'rectangle', label: 'Add a box', Icon: Square },
  { id: 'ellipse', label: 'Add a cylinder', Icon: Circle },
  { id: 'diamond', label: 'Add a prism', Icon: Diamond },
] as const
/** Fills offered in 3D: the canvas's own pastel palette. */
const COLORS = ['transparent', '#ffc9c9', '#ffec99', '#b2f2bb', '#a5d8ff', '#d0bfff', '#e9ecef']
const MODE_KEY = 'boardwright-3d-mode'

interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  content: THREE.Group | null
  floor: THREE.GridHelper | null
  draw: () => void
  /** Runs after every draw, to keep the grips on the model. */
  afterDraw: () => void
  frame: (from?: 'corner' | 'top') => void
}

const centreOf = (s: Solid) => ({ x: s.footprint.x + s.footprint.width / 2, y: s.footprint.y + s.footprint.height / 2 })
const find = (root: THREE.Object3D, key: 'solid' | 'labelOf', id: string) => {
  let found: THREE.Object3D | null = null
  root.traverse((o) => o.userData[key] === id && (found = o))
  return found as THREE.Object3D | null
}

/** Shows a solid as it would be after an edit, by reshaping the object already on screen. */
function preview(root: THREE.Object3D, from: Solid, to: Solid) {
  const mesh = find(root, 'solid', from.id), label = find(root, 'labelOf', from.id)
  const c0 = centreOf(from), c1 = centreOf(to)
  const top = to.lift + Math.max(to.height, 0.5)
  if (mesh) {
    // Undo the old turn, stretch along the shape's own sides, then turn and place it anew.
    mesh.matrixAutoUpdate = false
    mesh.matrix
      .makeTranslation(c1.x, to.lift, c1.y)
      .multiply(new THREE.Matrix4().makeRotationY(-to.angle))
      .multiply(new THREE.Matrix4().makeScale(to.footprint.width / from.footprint.width, Math.max(to.height, 0.5) / Math.max(from.height, 0.5), to.footprint.height / from.footprint.height))
      .multiply(new THREE.Matrix4().makeRotationY(from.angle))
      .multiply(new THREE.Matrix4().makeTranslation(-c0.x, 0, -c0.y))
    mesh.matrixWorldNeedsUpdate = true
  }
  if (label) {
    label.position.set(c1.x, top + 0.4, c1.y)
    label.rotation.y = -to.angle
  }
}

export default function Scene3D(props: {
  getElements: () => readonly ExcalidrawElement[]
  /** Changes whenever the drawing does. */
  version: number
  theme: Theme
  layers: Layer[]
  onLayers: (layers: Layer[]) => void
  onChange: (id: string, change: SolidChange) => void
  /** Adds a shape to the drawing, centred on a point of the canvas, and returns its id. */
  onCreate: (kind: NewKind, x: number, y: number, layer: string) => string | null
  onDelete: (ids: string[]) => void
  /** Replaces two solids with their union, overlap or difference. Returns the new shapes' ids. */
  onCombine: (a: string, b: string, op: BooleanOp) => string[] | null
}) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [tool, setTool] = useState<'select' | NewKind>('select')
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(MODE_KEY) as Mode) || 'solid')
  const [fontsReady, setFontsReady] = useState(false)
  /** The model's width, height and depth, for pointing the camera at all of it. */
  const extent = useRef<[number, number, number]>([400, 40, 400])
  /** Where the middle of the model is now, on the stage. It moves as the model is edited. */
  const middle = useRef(new THREE.Vector3())
  /** Whether the camera has been pointed at the model yet, on the current stage. */
  const framed = useRef(false)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const grips = useRef(new Map<Grip, HTMLButtonElement>())
  /** The one selected solid as it is right now, mid-drag included. */
  const live = useRef<Solid | null>(null)

  const model = useMemo(() => {
    const all = buildModel(props.getElements())
    const off = new Set(props.layers.filter((l) => !l.visible).map((l) => l.id))
    return { ...all, everySolid: all.solids, solids: all.solids.filter((s) => !off.has(s.layer)) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.version, props.layers])
  const picked = selected.map((id) => model.solids.find((s) => s.id === id)).filter((s) => !!s)
  const solid = picked.length === 1 ? picked[0] : undefined
  live.current = solid ?? null

  // The stage's event handlers are set up once; they read the latest values from here.
  const now = useRef({ tool, props })
  now.current = { tool, props }

  useEffect(() => void loadCanvasFonts().then(() => setFontsReady(true)), [])

  // The stage: renderer, camera, lights. Drawn only when something changes, not on every frame.
  useEffect(() => {
    const el = host.current!
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    } catch {
      setFailed(true)
      return
    }
    // A new stage has a new camera, which has not been pointed at anything.
    framed.current = false
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    el.append(renderer.domElement)
    renderer.domElement.setAttribute('aria-label', '3D model. Drag to turn, scroll to zoom, right-drag to pan.')

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 1, 20000)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.7))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6)
    sun.position.set(-0.6, 1, 0.45)
    scene.add(sun)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.maxPolarAngle = Math.PI / 2 - 0.02
    controls.zoomToCursor = true
    let queued = false
    const draw = () => {
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        renderer.render(scene, camera)
        stage.current?.afterDraw()
      })
    }
    controls.addEventListener('change', draw)

    const frame: Stage['frame'] = (from = 'corner') => {
      // The first call can come before the stage has been measured.
      if (el.clientWidth && el.clientHeight) {
        camera.aspect = el.clientWidth / el.clientHeight
        camera.updateProjectionMatrix()
      }
      // Back the camera off along its line of sight until every corner of the model's box is in view.
      const [w, tall, depth] = extent.current
      const m = middle.current
      const corners = [-1, 1].flatMap((x) => [0, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3(m.x + (x * w) / 2, y * tall, m.z + (z * depth) / 2))))
      const dir = from === 'top' ? new THREE.Vector3(0, 1, 0.001) : new THREE.Vector3(0.75, 0.8, 0.95)
      dir.normalize()
      controls.target.copy(m)
      let d = Math.max(w, depth, tall, 100) * 2
      for (let i = 0; i < 5; i++) {
        camera.position.copy(m).addScaledVector(dir, d)
        camera.lookAt(m)
        camera.updateMatrixWorld()
        const reach = Math.max(...corners.map((c) => c.clone().project(camera)).map((c) => Math.max(Math.abs(c.x), Math.abs(c.y))))
        d *= Math.max(0.2, reach) / 0.78
      }
      camera.position.copy(m).addScaledVector(dir, d)
      controls.update()
      draw()
    }
    const resize = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return
      renderer.setSize(el.clientWidth, el.clientHeight)
      camera.aspect = el.clientWidth / el.clientHeight
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      stage.current?.afterDraw()
    })
    resize.observe(el)

    const rayAt = (e: { clientX: number; clientY: number }) => {
      const box = renderer.domElement.getBoundingClientRect()
      const ray = new THREE.Raycaster()
      ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera)
      return ray
    }
    const solidAt = (e: PointerEvent) => rayAt(e).intersectObjects(scene.children, true).find((h) => h.object.userData.solid)

    // Pressing on the selected solid drags it across the ground instead of turning the camera.
    // Listening on the way down to the canvas is what lets this get in before the camera controls.
    let down: [number, number] | null = null
    const onDown = (e: PointerEvent) => {
      if (e.target !== renderer.domElement) return
      down = [e.clientX, e.clientY]
      const hit = e.button === 0 && !e.shiftKey && now.current.tool === 'select' ? solidAt(e) : undefined
      const start = live.current
      const root = stage.current?.content
      if (!hit || !start || !root || hit.object.userData.solid !== start.id) return
      e.stopPropagation()
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point)
      const move = (ev: PointerEvent) => {
        const p = rayAt(ev).ray.intersectPlane(plane, new THREE.Vector3())
        if (!p) return
        const d = p.sub(hit.point)
        live.current = { ...start, footprint: { ...start.footprint, x: start.footprint.x + d.x, y: start.footprint.y + d.z } }
        preview(root, start, live.current)
        draw()
      }
      const done = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', done)
        const end = live.current
        if (end && end !== start && Math.hypot(end.footprint.x - start.footprint.x, end.footprint.y - start.footprint.y) > 1)
          now.current.props.onChange(start.id, { placement: { ...end.footprint, angle: end.angle } })
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', done)
    }
    // A click that is not the end of a drag places a new shape, or picks the solid under the pointer.
    const onUp = (e: PointerEvent) => {
      if (e.target !== renderer.domElement || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return
      const { tool, props } = now.current
      if (tool !== 'select') {
        const p = rayAt(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
        if (!p) return
        origin.current ??= { x: 0, y: 0 }
        const layer = props.layers.find((l) => l.visible)?.id ?? BASE_LAYER
        const id = props.onCreate(tool, p.x + origin.current.x, p.z + origin.current.y, layer)
        setSelected(id ? [id] : [])
        setTool('select')
        return
      }
      const id = solidAt(e)?.object.userData.solid as string | undefined
      // Shift adds to, or takes from, what is already selected.
      if (e.shiftKey) setSelected((cur) => (!id ? cur : cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
      else setSelected(id ? [id] : [])
    }
    el.addEventListener('pointerdown', onDown, true)
    el.addEventListener('pointerup', onUp)

    stage.current = { renderer, scene, camera, controls, content: null, floor: null, draw, afterDraw: () => {}, frame }
    return () => {
      resize.disconnect()
      el.removeEventListener('pointerdown', onDown, true)
      el.removeEventListener('pointerup', onUp)
      controls.dispose()
      if (stage.current?.content) dispose(stage.current.content)
      renderer.dispose()
      renderer.domElement.remove()
      stage.current = null
    }
  }, [])

  // The model: rebuilt whenever the drawing, the theme, the selection or the display mode changes.
  useEffect(() => {
    const st = stage.current
    if (!st) return
    if (st.content) {
      st.scene.remove(st.content)
      dispose(st.content)
    }
    if (st.floor) {
      st.scene.remove(st.floor)
      st.floor.dispose()
    }
    const { theme } = props
    st.scene.background = new THREE.Color(theme.canvas)
    // The first drawing seen sets the centre, so the model stays put while it is edited.
    if (!origin.current && model.bounds.width + model.bounds.height > 0)
      origin.current = { x: model.bounds.x + model.bounds.width / 2, y: model.bounds.y + model.bounds.height / 2 }
    st.content = buildGroup(model, { dark: theme.dark, blank: theme.dark ? theme.raised : '#ffffff' }, origin.current ?? undefined)
    st.content.traverse((o) => {
      if (!o.userData.solid) return
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial
      if (selected.includes(o.userData.solid)) {
        m.emissive = new THREE.Color(theme.accent)
        m.emissiveIntensity = 0.35
      }
      // Wireframe keeps only the edges; x-ray makes every solid see-through.
      if (mode === 'wire') m.visible = false
      if (mode === 'xray') {
        m.transparent = true
        m.opacity = Math.min(m.opacity, 0.28)
        m.depthWrite = false
      }
    })
    st.scene.add(st.content)

    const tallest = Math.max(0, ...model.solids.map((s) => s.lift + s.height))
    // An empty drawing still needs a sensible patch of ground to look at.
    const blank = !(model.solids.length + model.paths.length + model.labels.length)
    extent.current = blank ? [700, 0, 450] : [Math.max(model.bounds.width, 40), tallest, Math.max(model.bounds.height, 40)]
    const o = origin.current ?? { x: 0, y: 0 }
    if (blank) middle.current.set(0, 0, 0)
    else middle.current.set(model.bounds.x + model.bounds.width / 2 - o.x, 0, model.bounds.y + model.bounds.height / 2 - o.y)
    const span = Math.max(400, Math.ceil((Math.max(model.bounds.width, model.bounds.height) * 1.6) / 200) * 200)
    st.floor = new THREE.GridHelper(span, span / 40, theme.border, theme.border)
    ;(st.floor.material as THREE.Material).transparent = true
    ;(st.floor.material as THREE.Material).opacity = 0.55
    st.floor.position.set(Math.round(middle.current.x / 40) * 40, -0.2, Math.round(middle.current.z / 40) * 40)
    st.scene.add(st.floor)

    if (!framed.current) {
      framed.current = true
      st.frame()
    }
    st.draw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, props.theme, selected.join(), mode, fontsReady, failed])

  /** Where a grip sits on a solid, turned with it. */
  const gripPoint = (s: Solid, grip: Grip) => {
    const o = origin.current ?? { x: 0, y: 0 }
    const c = centreOf(s)
    const { width: w, height: h } = s.footprint
    const top = s.lift + s.height, mid = s.lift + s.height / 2
    const [lx, lz, y] =
      grip === 'top' ? [0, 0, top]
      : grip === 'left' ? [-w / 2, 0, mid]
      : grip === 'right' ? [w / 2, 0, mid]
      : grip === 'back' ? [0, -h / 2, mid]
      : grip === 'front' ? [0, h / 2, mid]
      : [0, -h / 2 - 34, top]
    const cos = Math.cos(s.angle), sin = Math.sin(s.angle)
    return new THREE.Vector3(c.x + lx * cos - lz * sin - o.x, y, c.y + lx * sin + lz * cos - o.y)
  }

  // Keep the grips (plain buttons over the picture) on the model as the camera moves.
  useEffect(() => {
    const st = stage.current
    if (!st) return
    st.afterDraw = () => {
      const s = live.current
      const w = st.renderer.domElement.clientWidth, h = st.renderer.domElement.clientHeight
      for (const [grip, el] of grips.current) {
        if (!s) continue
        const p = gripPoint(s, grip).project(st.camera)
        el.style.visibility = p.z < 1 ? 'visible' : 'hidden'
        el.style.transform = `translate(${((p.x + 1) / 2) * w}px, ${((1 - p.y) / 2) * h}px)`
      }
    }
    st.afterDraw()
  })

  const startDrag = (grip: Grip, e: React.PointerEvent<HTMLButtonElement>) => {
    const st = stage.current
    const start = live.current
    const root = st?.content
    if (!st || !start || !root || e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const anchor = gripPoint(start, grip)
    // Height is dragged in an upright plane facing the camera; everything else along the ground.
    const facing = st.camera.getWorldDirection(new THREE.Vector3()).setY(0)
    const plane =
      grip === 'top'
        ? new THREE.Plane().setFromNormalAndCoplanarPoint(facing.lengthSq() > 1e-4 ? facing.normalize() : new THREE.Vector3(0, 0, 1), anchor)
        : new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), anchor)
    const at = (ev: { clientX: number; clientY: number }) => {
      const box = st.renderer.domElement.getBoundingClientRect()
      const ray = new THREE.Raycaster()
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - box.left) / box.width) * 2 - 1, -((ev.clientY - box.top) / box.height) * 2 + 1), st.camera)
      return ray.ray.intersectPlane(plane, new THREE.Vector3())
    }
    const from = at(e)
    if (!from) return
    const f0 = start.footprint
    const c0 = centreOf(start), o = origin.current ?? { x: 0, y: 0 }
    const cos = Math.cos(start.angle), sin = Math.sin(start.angle)
    const bearing = (p: THREE.Vector3) => Math.atan2(p.z + o.y - c0.y, p.x + o.x - c0.x)

    const move = (ev: PointerEvent) => {
      const p = at(ev)
      if (!p) return
      let next: Solid
      if (grip === 'top') next = { ...start, height: Math.round(Math.min(MAX_HEIGHT, Math.max(0, start.height + p.y - from.y))) }
      else if (grip === 'turn') {
        let angle = start.angle + bearing(p) - bearing(from)
        if (ev.shiftKey) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12)
        next = { ...start, angle }
      } else {
        // How far the pointer went along the shape's own width and depth.
        const d = p.sub(from)
        const along = d.x * cos + d.z * sin, across = -d.x * sin + d.z * cos
        const sign = grip === 'left' || grip === 'back' ? -1 : 1
        const wide = grip === 'left' || grip === 'right'
        const size = Math.max(MIN_SIDE, (wide ? f0.width : f0.height) + sign * (wide ? along : across))
        // The opposite side stays put, so the centre moves by half the change.
        const shift = (sign * (size - (wide ? f0.width : f0.height))) / 2
        const cx = c0.x + (wide ? cos : -sin) * shift, cy = c0.y + (wide ? sin : cos) * shift
        const width = wide ? size : f0.width, height = wide ? f0.height : size
        next = { ...start, footprint: { x: cx - width / 2, y: cy - height / 2, width, height } }
      }
      live.current = next
      preview(root, start, next)
      st.draw()
    }
    const done = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', done)
      el.removeEventListener('pointercancel', done)
      const end = live.current
      if (!end || end === start) return
      if (grip === 'top') props.onChange(start.id, { height: end.height, lift: start.lift })
      else props.onChange(start.id, { placement: { ...end.footprint, angle: end.angle } })
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', done)
    el.addEventListener('pointercancel', done)
  }

  const remove = () => {
    if (picked.length) props.onDelete(picked.map((s) => s.id))
    setSelected([])
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable], dialog')) return
      if (e.key === 'Delete' || e.key === 'Backspace') remove()
      else if (e.key === 'Escape') {
        if (tool !== 'select') setTool('select')
        else setSelected([])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (failed)
    return (
      <div className="loading">
        <p>This browser could not start 3D graphics (WebGL). The drawing itself is unaffected.</p>
      </div>
    )

  const empty = !model.everySolid.length
  const change = (c: SolidChange) => solid && props.onChange(solid.id, c)
  const placement = (patch: Partial<Placement>) => solid && change({ placement: { ...solid.footprint, angle: solid.angle, ...patch } })
  /** Grows or shrinks the solid in every direction about its centre. */
  const scaleBy = (k: number) => {
    if (!solid || !(k > 0)) return
    const c = centreOf(solid)
    const width = Math.max(MIN_SIDE, solid.footprint.width * k), height = Math.max(MIN_SIDE, solid.footprint.height * k)
    change({ placement: { x: c.x - width / 2, y: c.y - height / 2, width, height, angle: solid.angle }, height: Math.min(MAX_HEIGHT, solid.height * k), lift: solid.lift })
  }
  const combineAs = (op: BooleanOp) => {
    const made = props.onCombine(picked[0].id, picked[1].id, op)
    if (made) setSelected(made.slice(0, 1))
  }
  const degrees = solid ? Math.round((((solid.angle * 180) / Math.PI) % 360 + 360) % 360) : 0
  const setLayers = (next: Layer[]) => {
    props.onLayers(next)
    // Something on a layer that was just switched off can no longer be selected.
    const off = new Set(next.filter((l) => !l.visible).map((l) => l.id))
    setSelected((cur) => cur.filter((id) => !off.has(model.everySolid.find((s) => s.id === id)?.layer ?? '')))
  }

  return (
    <div className="three">
      <div className={`three-stage${tool === 'select' ? '' : ' placing'}`} ref={host}>
        {solid &&
          GRIPS.map((grip) => (
            <button
              key={grip}
              ref={(el) => void (el ? grips.current.set(grip, el) : grips.current.delete(grip))}
              className={`grip grip-${grip}`}
              aria-label={GRIP_LABEL[grip]}
              title={GRIP_LABEL[grip]}
              onPointerDown={(e) => startDrag(grip, e)}
            />
          ))}
      </div>
      <div className="three-toolbar" role="toolbar" aria-label="3D tools">
        {TOOLS.map(({ id, label, Icon }) => (
          <button key={id} className="icon-btn" aria-pressed={tool === id} aria-label={label}
            title={label}
            onClick={() => {
              setTool(id)
              // Grips would sit in the way of the click that places the new shape.
              if (id !== 'select') setSelected([])
            }}
          >
            <Icon size={17} />
          </button>
        ))}
        <hr />
        <button className="icon-btn" aria-label="Delete the selection" title="Delete the selection (Delete)" disabled={!picked.length} onClick={remove}>
          <Trash2 size={17} />
        </button>
      </div>
      <div className="three-tools">
        <button className="btn" onClick={() => stage.current?.frame()} title="Look at the whole model from a corner">
          <RotateCcw size={15} /> Reset view
        </button>
        <button className="btn" onClick={() => stage.current?.frame('top')} title="Look straight down, like the canvas">
          <ScanEye size={15} /> Top
        </button>
        <div className="segmented" role="group" aria-label="Display">
          {(['solid', 'wire', 'xray'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m)
                localStorage.setItem(MODE_KEY, m)
              }}
            >
              {m === 'solid' ? 'Solid' : m === 'wire' ? 'Wireframe' : 'X-ray'}
            </button>
          ))}
        </div>
      </div>

      <aside className="three-panel" aria-label="3D options">
        {solid ? (
          <>
            <h3>
              <Box size={15} /> {solid.label?.text.replace(/\s+/g, ' ') || 'Shape'}
            </h3>
            <Slider label="Height" value={solid.height} max={MAX_HEIGHT} onChange={(height) => change({ height, lift: solid.lift })} />
            <Slider label="Lift off the ground" value={solid.lift} max={MAX_HEIGHT} onChange={(lift) => change({ height: solid.height, lift })} />
            <div className="pair">
              <Field label="Width" value={solid.footprint.width} min={MIN_SIDE} max={5000} onChange={(width) => placement({ width })} />
              <Field label="Depth" value={solid.footprint.height} min={MIN_SIDE} max={5000} onChange={(height) => placement({ height })} />
              <Field label="Turn (°)" value={degrees} min={0} max={359} onChange={(d) => placement({ angle: (d * Math.PI) / 180 })} />
              <Scale onApply={scaleBy} />
            </div>
            <Slider label="Opacity (%)" value={solid.opacity * 100} min={10} max={100} step={5} onChange={(opacity) => change({ opacity })} />
            <div className="swatches" role="group" aria-label="Colour">
              {COLORS.map((c) => (
                <button
                  key={c}
                  className={c === 'transparent' ? 'none' : ''}
                  style={{ background: c === 'transparent' ? undefined : c }}
                  aria-label={c === 'transparent' ? 'No fill' : `Colour ${c}`}
                  aria-pressed={(solid.fill ?? 'transparent') === c}
                  onClick={() => change({ color: c })}
                />
              ))}
            </div>
            <label className="field">
              <span>Layer</span>
              <select value={props.layers.some((l) => l.id === solid.layer) ? solid.layer : BASE_LAYER} onChange={(e) => change({ layer: e.target.value })}>
                {props.layers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input type="checkbox" checked={solid.onCanvas} onChange={(e) => change({ onCanvas: e.target.checked })} />
              <span>Show its top view on the canvas</span>
            </label>
            <button className="btn small" disabled={!solid.custom} onClick={() => change({ auto: true })}>
              Automatic height
            </button>
          </>
        ) : picked.length === 2 ? (
          <>
            <h3>
              <Box size={15} /> 2 shapes
            </h3>
            <p className="note">Combine them into one shape. The first one you picked keeps its colour.</p>
            <div className="stack">
              <button className="btn" onClick={() => combineAs('union')}>Union: join both</button>
              <button className="btn" onClick={() => combineAs('intersect')}>Intersection: keep the overlap</button>
              <button className="btn" onClick={() => combineAs('subtract')}>Subtract: cut the second from the first</button>
            </div>
          </>
        ) : picked.length > 2 ? (
          <p className="note">{picked.length} shapes selected. Pick exactly two to combine them, or press Delete to remove them.</p>
        ) : (
          <p className="note">
            {tool !== 'select'
              ? 'Click on the ground to place the shape. Press Escape to cancel.'
              : empty
                ? 'Pick a shape on the left and click the ground to place it, or draw on the canvas and come back.'
                : 'Click a shape to select it: drag it to move it, drag its dots to resize or turn it. Shift-click a second shape to combine them. Drag elsewhere to turn the view, scroll to zoom, right-drag to pan.'}
          </p>
        )}

        <section className="layers" aria-label="Layers">
          <header>
            <h3>Layers</h3>
            <button
              className="icon-btn"
              aria-label="Add a layer"
              title="Add a layer"
              onClick={async () => {
                const name = await promptDialog({ title: 'New layer', label: 'Name', initial: `Layer ${props.layers.length + 1}`, confirm: 'Add layer' })
                if (name) setLayers([...props.layers, { id: crypto.randomUUID(), name, visible: true }])
              }}
            >
              <Plus size={15} />
            </button>
          </header>
          <ul>
            {props.layers.map((l) => {
              const count = model.everySolid.filter((s) => (props.layers.some((x) => x.id === s.layer) ? s.layer : BASE_LAYER) === l.id).length
              return (
                <li key={l.id}>
                  <button
                    className="icon-btn"
                    aria-pressed={l.visible}
                    aria-label={`${l.visible ? 'Hide' : 'Show'} ${l.name}`}
                    title={l.visible ? 'Hide this layer' : 'Show this layer'}
                    onClick={() => setLayers(props.layers.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)))}
                  >
                    {l.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>
                  <button
                    className="layer-name"
                    title="Rename"
                    onClick={async () => {
                      const name = await promptDialog({ title: 'Rename layer', label: 'Name', initial: l.name, confirm: 'Rename' })
                      if (name) setLayers(props.layers.map((x) => (x.id === l.id ? { ...x, name } : x)))
                    }}
                  >
                    {l.name}
                  </button>
                  <span className="count">{count || ''}</span>
                  {l.id !== BASE_LAYER && (
                    <button
                      className="icon-btn"
                      aria-label={`Remove ${l.name}`}
                      title={count ? 'Remove this layer; its shapes move to the first layer' : 'Remove this layer'}
                      onClick={() => setLayers(props.layers.filter((x) => x.id !== l.id))}
                    >
                      <X size={14} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      </aside>
    </div>
  )
}

function Field(props: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        min={props.min}
        max={props.max}
        value={Math.round(props.value)}
        onChange={(e) => props.onChange(Math.min(props.max, Math.max(props.min, Number(e.target.value) || props.min)))}
      />
    </label>
  )
}

/** Scaling is relative, so it is typed and then applied, rather than tracked as a value. */
function Scale({ onApply }: { onApply: (k: number) => void }) {
  const [percent, setPercent] = useState('100')
  const apply = () => {
    const k = Number(percent) / 100
    if (k > 0 && k !== 1) onApply(k)
    setPercent('100')
  }
  return (
    <label className="field">
      <span>Scale (%)</span>
      <input
        type="number"
        min={10}
        max={1000}
        value={percent}
        title="Type a percentage and press Enter"
        onChange={(e) => setPercent(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => e.key === 'Enter' && apply()}
      />
    </label>
  )
}

function Slider(props: { label: string; value: number; min?: number; max: number; step?: number; onChange: (v: number) => void }) {
  const v = Math.round(props.value)
  const min = props.min ?? 0
  const set = (raw: string) => props.onChange(Math.min(props.max, Math.max(min, Number(raw) || min)))
  return (
    <label className="slider">
      <span>{props.label}</span>
      <input type="range" min={min} max={props.max} step={props.step ?? 2} value={v} onChange={(e) => set(e.target.value)} />
      <input type="number" min={min} max={props.max} value={v} aria-label={`${props.label} (number)`} onChange={(e) => set(e.target.value)} />
    </label>
  )
}
