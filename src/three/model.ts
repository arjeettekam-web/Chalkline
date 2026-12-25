// Turns a drawing into a description of a 3D model. Pure geometry, no rendering:
// closed shapes become solids, lines and arrows lie flat, text becomes labels.
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

export type Point = [number, number]

export interface Label {
  text: string
  fontSize: number
  fontFamily: number
  color: string
  textAlign: string
  /** Centre, size and turn of the text box, in drawing coordinates. */
  cx: number
  cy: number
  width: number
  height: number
  angle: number
}

export interface Solid {
  id: string
  /** The shape seen from above, in drawing coordinates. */
  outline: Point[]
  height: number
  /** How far its base sits above the ground. */
  lift: number
  /** null: the drawing leaves it unfilled. */
  fill: string | null
  stroke: string
  opacity: number
  /** Whether the height or lift was set by hand rather than worked out. */
  custom: boolean
  /** The shape's own box on the canvas, before it is turned. */
  footprint: Footprint
  /** How far it is turned about its centre, in radians (clockwise seen from above). */
  angle: number
  layer: string
  /** Whether its top view shows on the canvas. */
  onCanvas: boolean
  label?: Label
}

export interface Footprint {
  x: number
  y: number
  width: number
  height: number
}

export interface Path {
  id: string
  points: Point[]
  lift: number
  stroke: string
  width: number
  startArrow: boolean
  endArrow: boolean
}

export interface Model {
  solids: Solid[]
  paths: Path[]
  /** Text that is not inside a shape, laid flat. */
  labels: (Label & { id: string; lift: number })[]
  bounds: { x: number; y: number; width: number; height: number }
}

export const DEFAULT_HEIGHT = 40
/** A shape that has other shapes inside it becomes a thin base for them to stand on. */
export const PLATE_HEIGHT = 6
export const MAX_HEIGHT = 600

export interface SolidProps {
  height?: number
  lift?: number
  layer?: string
  /**
   * Set while the shape is kept off the canvas: it is made see-through and locked there,
   * and this remembers how it looked.
   */
  hidden?: { opacity: number; locked: boolean }
}

export interface Layer {
  id: string
  name: string
  visible: boolean
}
export const BASE_LAYER = 'base'
export const defaultLayers = (): Layer[] => [{ id: BASE_LAYER, name: 'Layer 1', visible: true }]
export const solidProps = (e: ExcalidrawElement): SolidProps => e.customData?.solid ?? {}

const rotate = ([x, y]: Point, cx: number, cy: number, angle: number): Point => {
  if (!angle) return [x, y]
  const c = Math.cos(angle), s = Math.sin(angle)
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]
}

function roundedRect(x: number, y: number, w: number, h: number, r: number): Point[] {
  const pts: Point[] = []
  const corner = (cx: number, cy: number, from: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = from + (i / 6) * (Math.PI / 2)
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
    }
  }
  corner(x + w - r, y + r, -Math.PI / 2)
  corner(x + w - r, y + h - r, 0)
  corner(x + r, y + h - r, Math.PI / 2)
  corner(x + r, y + r, Math.PI)
  return pts
}

/** At most `max` points, evenly picked. */
const thin = (pts: Point[], max: number) => {
  if (pts.length <= max) return pts
  const step = pts.length / max
  return Array.from({ length: max }, (_, i) => pts[Math.floor(i * step)])
}

/**
 * A shape's own box on the canvas, before it is turned. Outlines are placed by their
 * first point, so their box has to be worked out from all of them.
 */
export function boxOfElement(e: ExcalidrawElement): Footprint {
  if (!('points' in e) || !e.points.length) return { x: e.x, y: e.y, width: e.width, height: e.height }
  const xs = e.points.map((p) => p[0]), ys = e.points.map((p) => p[1])
  const left = Math.min(...xs), top = Math.min(...ys)
  return { x: e.x + left, y: e.y + top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
}

function outlineOf(e: ExcalidrawElement): Point[] | null {
  const { x, y } = e
  const b = boxOfElement(e)
  const w = b.width, h = b.height
  const cx = b.x + w / 2, cy = b.y + h / 2
  let pts: Point[] | null = null
  if (e.type === 'rectangle') {
    const r = e.roundness ? Math.min(w, h) * 0.2 : 0
    pts = r > 1 ? roundedRect(x, y, w, h, Math.min(r, 32)) : [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
  } else if (e.type === 'diamond') {
    pts = [[cx, y], [x + w, cy], [cx, y + h], [x, cy]]
  } else if (e.type === 'ellipse') {
    pts = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2
      return [cx + (w / 2) * Math.cos(a), cy + (h / 2) * Math.sin(a)] as Point
    })
  } else if (e.type === 'line' || e.type === 'freedraw') {
    // A line that returns to where it started, or a freehand loop that nearly does, encloses a shape.
    const p = e.points
    if (p.length < 4) return null
    const gap = Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1])
    const closed = e.type === 'line' ? gap <= 2 : p.length >= 8 && gap < 0.12 * Math.max(w, h)
    if (!closed) return null
    pts = thin(p.slice(0, gap <= 2 ? -1 : undefined).map(([px, py]) => [x + px, y + py] as Point), 120)
  }
  if (!pts || w < 2 || h < 2) return null
  return pts.map((p) => rotate(p, cx, cy, e.angle))
}

const boxOf = (pts: Point[]) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}
type Box = ReturnType<typeof boxOf>
const inside = (b: Box, [px, py]: Point, pad = 0) => px >= b.x - pad && px <= b.x + b.width + pad && py >= b.y - pad && py <= b.y + b.height + pad
const contains = (outer: Box, inner: Box) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height &&
  inner.width * inner.height < outer.width * outer.height

const labelOf = (t: Extract<ExcalidrawElement, { type: 'text' }>): Label => ({
  text: t.text,
  fontSize: t.fontSize,
  fontFamily: t.fontFamily,
  color: t.strokeColor,
  textAlign: t.textAlign,
  cx: t.x + t.width / 2,
  cy: t.y + t.height / 2,
  width: t.width,
  height: t.height,
  angle: t.angle,
})

export function buildModel(elements: readonly ExcalidrawElement[]): Model {
  const live = elements.filter((e) => !e.isDeleted)
  const byId = new Map(live.map((e) => [e.id, e]))

  const shapes = live.flatMap((e) => {
    const outline = outlineOf(e)
    return outline ? [{ e, outline, box: boxOf(outline) }] : []
  })

  // Heights first: a shape that surrounds others is a plate unless told otherwise.
  const height = new Map<string, number>()
  for (const s of shapes) {
    const set = solidProps(s.e).height
    const plate = shapes.some((o) => o !== s && contains(s.box, o.box))
    height.set(s.e.id, Math.min(MAX_HEIGHT, Math.max(0, set ?? (plate ? PLATE_HEIGHT : DEFAULT_HEIGHT))))
  }
  // Then lifts, largest shapes first, so each one stands on whatever surrounds it.
  const lift = new Map<string, number>()
  for (const s of [...shapes].sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)) {
    const under = shapes.filter((o) => o !== s && contains(o.box, s.box))
    const rest = Math.max(0, ...under.map((o) => lift.get(o.e.id)! + height.get(o.e.id)!))
    lift.set(s.e.id, Math.max(0, solidProps(s.e).lift ?? rest))
  }

  const solids: Solid[] = shapes.map(({ e, outline }) => {
    const text = e.boundElements?.map((b) => byId.get(b.id)).find((b) => b?.type === 'text')
    const p = solidProps(e)
    return {
      id: e.id,
      outline,
      height: height.get(e.id)!,
      lift: lift.get(e.id)!,
      fill: e.backgroundColor === 'transparent' ? null : e.backgroundColor,
      stroke: e.strokeColor,
      opacity: (p.hidden?.opacity ?? e.opacity) / 100,
      custom: p.height !== undefined || p.lift !== undefined,
      footprint: boxOfElement(e),
      angle: e.angle,
      layer: p.layer ?? BASE_LAYER,
      onCanvas: !p.hidden,
      label: text?.type === 'text' ? labelOf(text) : undefined,
    }
  })
  const solidBoxes = shapes.map((s) => ({ box: s.box, top: lift.get(s.e.id)! + height.get(s.e.id)!, id: s.e.id }))
  /** The top of the highest solid under every one of these points; flat things rest there. */
  const restingAt = (pts: Point[], pad = 0) => Math.max(0, ...solidBoxes.filter((s) => pts.every((p) => inside(s.box, p, pad))).map((s) => s.top))

  const shapeIds = new Set(shapes.map((s) => s.e.id))
  const paths: Path[] = []
  const labels: Model['labels'] = []
  for (const e of live) {
    if (shapeIds.has(e.id)) continue
    if (e.type === 'arrow' || e.type === 'line' || e.type === 'freedraw') {
      const b = boxOfElement(e)
      const centre = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      const points = thin(e.points.map(([px, py]) => rotate([e.x + px, e.y + py], centre.x, centre.y, e.angle)), 200)
      if (points.length < 2) continue
      paths.push({
        id: e.id,
        points,
        lift: restingAt([points[0], points[points.length - 1]]),
        stroke: e.strokeColor,
        width: e.strokeWidth,
        startArrow: e.type !== 'freedraw' && !!e.startArrowhead,
        endArrow: e.type !== 'freedraw' && !!e.endArrowhead,
      })
      const text = e.boundElements?.map((b) => byId.get(b.id)).find((b) => b?.type === 'text')
      if (text?.type === 'text') labels.push({ ...labelOf(text), id: text.id, lift: restingAt([[text.x + text.width / 2, text.y + text.height / 2]]) })
    } else if (e.type === 'text' && !(e.containerId && byId.has(e.containerId))) {
      labels.push({ ...labelOf(e), id: e.id, lift: restingAt([[e.x + e.width / 2, e.y + e.height / 2]]) })
    }
  }

  const all = [...solids.flatMap((s) => s.outline), ...paths.flatMap((p) => p.points), ...labels.map((l) => [l.cx, l.cy] as Point)]
  return { solids, paths, labels, bounds: all.length ? boxOf(all) : { x: 0, y: 0, width: 0, height: 0 } }
}
