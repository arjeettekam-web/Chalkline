import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { Box, Circle, Diamond, MousePointer2, RotateCcw, ScanEye, Square, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { loadCanvasFonts } from '../editor/mermaid'
import type { Theme } from '../themes'
import { buildGroup, dispose } from './build'
import { buildModel, MAX_HEIGHT, type Footprint, type Solid, type SolidProps } from './model'
import { MIN_SIDE } from './resize'

interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  content: THREE.Group | null
  floor: THREE.GridHelper | null
  draw: () => void
  /** Runs after every draw, to keep the resize handles on the model. */
  afterDraw: () => void
  frame: (from?: 'corner' | 'top') => void
}

export default function Scene3D(props: {
  getElements: () => readonly ExcalidrawElement[]
  /** Changes whenever the drawing does. */
  version: number
  theme: Theme
  onEdit: (id: string, solid: SolidProps | null) => void
  /** Changes a shape's width and depth (its box on the canvas). */
  onResize: (id: string, box: Footprint) => void
  /** Slides a shape across the ground. */
  onMove: (id: string, dx: number, dy: number) => void
  /** Adds a shape to the drawing, centred on a point of the canvas, and returns its id. */
  onCreate: (kind: NewKind, x: number, y: number) => string | null
  onDelete: (id: string) => void
  onColor: (id: string, color: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [tool, setTool] = useState<'select' | NewKind>('select')
  // The stage's event handlers are set up once; they read the latest values from here.
  const now = useRef({ tool, selected, props })
  now.current = { tool, selected, props }
  const [fontsReady, setFontsReady] = useState(false)
  /** The model's width, height and depth, for pointing the camera at all of it. */
  const extent = useRef<[number, number, number]>([400, 40, 400])
  /** Whether the camera has been pointed at the model yet, on the current stage. */
  const framed = useRef(false)
  const origin = useRef<{ x: number; y: number } | null>(null)
  const handles = useRef(new Map<Grip, HTMLButtonElement>())
  /** The selected solid as it is right now, mid-drag included. */
  const live = useRef<Solid | null>(null)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => buildModel(props.getElements()), [props.version])
  const solid = model.solids.find((s) => s.id === selected)
  live.current = solid ?? null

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
    renderer.domElement.setAttribute('aria-label', '3D model. Drag to turn, scroll to zoom, right-drag to move.')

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
      const corners = [-1, 1].flatMap((x) => [0, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3((x * w) / 2, y * tall, (z * depth) / 2))))
      const dir = from === 'top' ? new THREE.Vector3(0, 1, 0.001) : new THREE.Vector3(0.75, 0.8, 0.95)
      dir.normalize()
      controls.target.set(0, 0, 0)
      let d = Math.max(w, depth, tall, 100) * 2
      for (let i = 0; i < 5; i++) {
        camera.position.copy(dir).multiplyScalar(d)
        camera.lookAt(0, 0, 0)
        camera.updateMatrixWorld()
        const reach = Math.max(...corners.map((c) => c.clone().project(camera)).map((c) => Math.max(Math.abs(c.x), Math.abs(c.y))))
        d *= Math.max(0.2, reach) / 0.78
      }
      camera.position.copy(dir).multiplyScalar(d)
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
      const hit = e.button === 0 && now.current.tool === 'select' ? solidAt(e) : undefined
      const start = live.current
      if (!hit || !start || hit.object.userData.solid !== start.id) return
      e.stopPropagation()
      const mesh = hit.object
      const label = stage.current?.content && findLabel(stage.current.content, start.id)
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), hit.point)
      const home = mesh.position.clone(), labelHome = label?.position.clone()
      let moved = new THREE.Vector3()
      const move = (ev: PointerEvent) => {
        const p = rayAt(ev).ray.intersectPlane(plane, new THREE.Vector3())
        if (!p) return
        moved = p.sub(hit.point).setY(0)
        mesh.position.copy(home).add(moved)
        if (label && labelHome) label.position.copy(labelHome).add(moved)
        live.current = {
          ...start,
          outline: start.outline.map(([x, y]) => [x + moved.x, y + moved.z]),
          footprint: start.footprint && { ...start.footprint, x: start.footprint.x + moved.x, y: start.footprint.y + moved.z },
        }
        draw()
      }
      const done = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', done)
        if (moved.length() > 1) now.current.props.onMove(start.id, moved.x, moved.z)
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
        setSelected(props.onCreate(tool, p.x + origin.current.x, p.z + origin.current.y))
        setTool('select')
        return
      }
      const hit = solidAt(e)
      setSelected(hit ? (hit.object.userData.solid as string) : null)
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

  // The model: rebuilt whenever the drawing, the theme or the selection changes.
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
    // The first drawing seen sets the centre, so the model stays put while it is resized.
    if (!origin.current && model.bounds.width + model.bounds.height > 0)
      origin.current = { x: model.bounds.x + model.bounds.width / 2, y: model.bounds.y + model.bounds.height / 2 }
    st.content = buildGroup(model, { dark: theme.dark, blank: theme.dark ? theme.raised : '#ffffff' }, origin.current ?? undefined)
    st.content.traverse((o) => {
      if (o.userData.solid !== selected) return
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial
      m.emissive = new THREE.Color(theme.accent)
      m.emissiveIntensity = 0.35
    })
    st.scene.add(st.content)

    const tallest = Math.max(0, ...model.solids.map((s) => s.lift + s.height))
    // An empty drawing still needs a sensible patch of ground to look at.
    const blank = !(model.solids.length + model.paths.length + model.labels.length)
    extent.current = blank ? [700, 0, 450] : [Math.max(model.bounds.width, 40), tallest, Math.max(model.bounds.height, 40)]
    const span = Math.max(400, Math.ceil((Math.max(model.bounds.width, model.bounds.height) * 1.6) / 200) * 200)
    st.floor = new THREE.GridHelper(span, span / 40, theme.border, theme.border)
    ;(st.floor.material as THREE.Material).transparent = true
    ;(st.floor.material as THREE.Material).opacity = 0.55
    st.floor.position.y = -0.2
    st.scene.add(st.floor)

    if (!framed.current) {
      framed.current = true
      st.frame()
    }
    st.draw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, props.theme, selected, fontsReady, failed])

  /** Where a grip sits: the middle of the top face, or the middle of a side. */
  const gripPoint = (s: Solid, grip: Grip) => {
    const o = origin.current ?? { x: 0, y: 0 }
    const xs = s.outline.map((p) => p[0]), ys = s.outline.map((p) => p[1])
    const b = s.footprint ?? { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
    const mid = s.lift + s.height / 2
    const [x, y, z] =
      grip === 'top' ? [b.x + b.width / 2, s.lift + s.height, b.y + b.height / 2]
      : grip === 'left' ? [b.x, mid, b.y + b.height / 2]
      : grip === 'right' ? [b.x + b.width, mid, b.y + b.height / 2]
      : grip === 'back' ? [b.x + b.width / 2, mid, b.y]
      : [b.x + b.width / 2, mid, b.y + b.height]
    return new THREE.Vector3(x - o.x, y, z - o.y)
  }

  // Keep the grips (plain buttons over the picture) on the model as the camera moves.
  useEffect(() => {
    const st = stage.current
    if (!st) return
    st.afterDraw = () => {
      const s = live.current
      const w = st.renderer.domElement.clientWidth, h = st.renderer.domElement.clientHeight
      for (const [grip, el] of handles.current) {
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
    if (!st || !start || e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const mesh = st.content && findSolid(st.content, start.id)
    const label = st.content && findLabel(st.content, start.id)
    const anchor = gripPoint(start, grip)
    // Height is dragged in an upright plane facing the camera; sides are dragged along the ground.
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

    const move = (ev: PointerEvent) => {
      const p = at(ev)
      if (!p) return
      const d = p.sub(from)
      let next: Solid = start
      if (grip === 'top') next = { ...start, height: Math.round(Math.min(MAX_HEIGHT, Math.max(0, start.height + d.y))) }
      else if (f0) {
        const f = { ...f0 }
        if (grip === 'left') { f.width = Math.max(MIN_SIDE, f0.width - d.x); f.x = f0.x + f0.width - f.width }
        if (grip === 'right') f.width = Math.max(MIN_SIDE, f0.width + d.x)
        if (grip === 'back') { f.height = Math.max(MIN_SIDE, f0.height - d.z); f.y = f0.y + f0.height - f.height }
        if (grip === 'front') f.height = Math.max(MIN_SIDE, f0.height + d.z)
        next = { ...start, footprint: f }
      }
      live.current = next
      // Show the change by stretching the existing solid; the real edit is made on release.
      if (mesh) {
        mesh.scale.y = Math.max(next.height, 0.5) / Math.max(start.height, 0.5)
        if (f0 && next.footprint) {
          const sx = next.footprint.width / f0.width, sz = next.footprint.height / f0.height
          mesh.scale.x = sx
          mesh.scale.z = sz
          mesh.position.x = next.footprint.x - f0.x * sx
          mesh.position.z = next.footprint.y - f0.y * sz
        }
      }
      if (label && next.footprint) {
        label.position.x = next.footprint.x + next.footprint.width / 2
        label.position.z = next.footprint.y + next.footprint.height / 2
      }
      if (label) label.position.y = next.lift + Math.max(next.height, 0.5) + 0.4
      st.draw()
    }
    const done = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', done)
      el.removeEventListener('pointercancel', done)
      const end = live.current
      if (!end || end === start) return
      if (grip === 'top') props.onEdit(start.id, { height: end.height, lift: start.lift })
      else if (end.footprint) props.onResize(start.id, end.footprint)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', done)
    el.addEventListener('pointercancel', done)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, [contenteditable], dialog')) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        props.onDelete(selected)
        setSelected(null)
      } else if (e.key === 'Escape') {
        if (tool !== 'select') setTool('select')
        else setSelected(null)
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

  const empty = !model.solids.length
  const edit = (patch: SolidProps) => solid && props.onEdit(solid.id, { height: solid.height, lift: solid.lift, ...patch })

  return (
    <div className="three">
      <div className={`three-stage${tool === 'select' ? '' : ' placing'}`} ref={host}>
        {solid &&
          (solid.footprint ? GRIPS : (['top'] as const)).map((grip) => (
            <button
              key={grip}
              ref={(el) => void (el ? handles.current.set(grip, el) : handles.current.delete(grip))}
              className={`grip grip-${grip}`}
              aria-label={grip === 'top' ? 'Drag to change the height' : `Drag the ${grip} side`}
              title={grip === 'top' ? 'Drag to change the height' : 'Drag to resize'}
              onPointerDown={(e) => startDrag(grip, e)}
            />
          ))}
      </div>
      <div className="three-toolbar" role="toolbar" aria-label="3D tools">
        {TOOLS.map(({ id, label, Icon }) => (
          <button key={id} className="icon-btn" aria-pressed={tool === id} aria-label={label} title={label} onClick={() => setTool(id)}>
            <Icon size={17} />
          </button>
        ))}
        <hr />
        <button
          className="icon-btn"
          aria-label="Delete the selected shape"
          title="Delete the selected shape (Delete)"
          disabled={!solid}
          onClick={() => {
            if (solid) props.onDelete(solid.id)
            setSelected(null)
          }}
        >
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
      </div>
      <aside className="three-panel" aria-label="3D options">
        {solid ? (
          <>
            <h3>
              <Box size={15} /> {solid.label?.text.replace(/\s+/g, ' ') || 'Shape'}
            </h3>
            <Slider label="Height" value={solid.height} max={MAX_HEIGHT} onChange={(height) => edit({ height })} />
            <Slider label="Lift off the ground" value={solid.lift} max={MAX_HEIGHT} onChange={(lift) => edit({ lift })} />
            {solid.footprint ? (
              <div className="pair">
                <Size label="Width" value={solid.footprint.width} onChange={(width) => props.onResize(solid.id, { ...solid.footprint!, width })} />
                <Size label="Depth" value={solid.footprint.height} onChange={(height) => props.onResize(solid.id, { ...solid.footprint!, height })} />
              </div>
            ) : (
              <p className="note">Turned shapes and hand-drawn outlines keep their footprint here. Resize them on the canvas.</p>
            )}
            <div className="swatches" role="group" aria-label="Colour">
              {COLORS.map((c) => (
                <button
                  key={c}
                  className={c === 'transparent' ? 'none' : ''}
                  style={{ background: c === 'transparent' ? undefined : c }}
                  aria-label={c === 'transparent' ? 'No fill' : `Colour ${c}`}
                  aria-pressed={(solid.fill ?? 'transparent') === c}
                  onClick={() => props.onColor(solid.id, c)}
                />
              ))}
            </div>
            <button className="btn small" disabled={!solid.custom} onClick={() => props.onEdit(solid.id, null)}>
              Back to automatic
            </button>
          </>
        ) : (
          <p className="note">
            {tool !== 'select'
              ? 'Click on the ground to place the shape. Press Escape to cancel.'
              : empty
                ? 'Pick a shape on the left and click the ground to place it, or draw on the canvas and come back.'
                : 'Click a shape to select it: drag it to move it, drag its dots to resize it. Drag elsewhere to turn the model, scroll to zoom, right-drag to pan.'}
          </p>
        )}
        <p className="note">Shapes become solids, a shape around others becomes their base, arrows and text lie flat. Edit the drawing on the canvas.</p>
      </aside>
    </div>
  )
}

export type NewKind = 'rectangle' | 'ellipse' | 'diamond'
const TOOLS = [
  { id: 'select', label: 'Select and move', Icon: MousePointer2 },
  { id: 'rectangle', label: 'Add a box', Icon: Square },
  { id: 'ellipse', label: 'Add a cylinder', Icon: Circle },
  { id: 'diamond', label: 'Add a prism', Icon: Diamond },
] as const
/** Fills offered in 3D: the canvas's own pastel palette. */
const COLORS = ['transparent', '#ffc9c9', '#ffec99', '#b2f2bb', '#a5d8ff', '#d0bfff', '#e9ecef']

type Grip = 'top' | 'left' | 'right' | 'back' | 'front'
const GRIPS: readonly Grip[] = ['top', 'left', 'right', 'back', 'front']

const findSolid = (root: THREE.Object3D, id: string) => {
  let found: THREE.Object3D | null = null
  root.traverse((o) => o.userData.solid === id && (found = o))
  return found as THREE.Object3D | null
}
const findLabel = (root: THREE.Object3D, id: string) => {
  let found: THREE.Object3D | null = null
  root.traverse((o) => o.userData.labelOf === id && (found = o))
  return found as THREE.Object3D | null
}

function Size(props: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        min={MIN_SIDE}
        max={5000}
        value={Math.round(props.value)}
        onChange={(e) => props.onChange(Math.min(5000, Math.max(MIN_SIDE, Number(e.target.value) || MIN_SIDE)))}
      />
    </label>
  )
}

function Slider(props: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const v = Math.round(props.value)
  const set = (raw: string) => props.onChange(Math.min(props.max, Math.max(0, Number(raw) || 0)))
  return (
    <label className="slider">
      <span>{props.label}</span>
      <input type="range" min={0} max={props.max} step={2} value={v} onChange={(e) => set(e.target.value)} />
      <input type="number" min={0} max={props.max} value={v} aria-label={`${props.label} (number)`} onChange={(e) => set(e.target.value)} />
    </label>
  )
}
