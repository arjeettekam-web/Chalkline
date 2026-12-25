import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { Footprint } from './model'

export const MIN_SIDE = 10

type Patch = Record<string, unknown>

/**
 * Gives a shape a new box and keeps what is attached to it in step: its label
 * stays centred, and the ends of arrows bound to it move with its edges.
 * `update` makes the changed copy of an element (the canvas needs its own, to track versions).
 */
export function resizeFootprint<E extends ExcalidrawElement>(
  elements: readonly E[],
  id: string,
  to: Footprint,
  update: (e: E, patch: Patch) => E = (e, patch) => ({ ...e, ...patch }),
): E[] {
  const shape = elements.find((e) => e.id === id)
  if (!shape) return [...elements]
  const from = { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
  const box = { ...to, width: Math.max(MIN_SIDE, to.width), height: Math.max(MIN_SIDE, to.height) }
  /** Where a point that kept its place relative to the old box lands in the new one. */
  const carry = (px: number, py: number): [number, number] => [
    box.x + ((px - from.x) / (from.width || 1)) * box.width,
    box.y + ((py - from.y) / (from.height || 1)) * box.height,
  ]

  return elements.map((e) => {
    if (e.isDeleted) return e
    if (e.id === id) return update(e, box)
    if (e.type === 'text' && e.containerId === id)
      return update(e, { x: box.x + (box.width - e.width) / 2, y: box.y + (box.height - e.height) / 2 })
    if (e.type === 'arrow' && (e.startBinding?.elementId === id || e.endBinding?.elementId === id)) {
      const pts = e.points.map(([px, py]) => [e.x + px, e.y + py] as [number, number])
      if (e.startBinding?.elementId === id) pts[0] = carry(...pts[0])
      if (e.endBinding?.elementId === id) pts[pts.length - 1] = carry(...pts[pts.length - 1])
      const [ox, oy] = pts[0]
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
      return update(e, {
        x: ox,
        y: oy,
        points: pts.map(([px, py]) => [px - ox, py - oy]),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      })
    }
    return e
  })
}

/** Slides a shape across the canvas, with its label and the arrow ends bound to it. */
export function moveShape<E extends ExcalidrawElement>(
  elements: readonly E[],
  id: string,
  dx: number,
  dy: number,
  update: (e: E, patch: Patch) => E = (e, patch) => ({ ...e, ...patch }),
): E[] {
  return elements.map((e) => {
    if (e.isDeleted) return e
    if (e.id === id || (e.type === 'text' && e.containerId === id)) return update(e, { x: e.x + dx, y: e.y + dy })
    if (e.type === 'arrow' && (e.startBinding?.elementId === id || e.endBinding?.elementId === id)) {
      const pts = e.points.map(([px, py]) => [e.x + px, e.y + py] as [number, number])
      const shift = (i: number) => (pts[i] = [pts[i][0] + dx, pts[i][1] + dy])
      if (e.startBinding?.elementId === id) shift(0)
      if (e.endBinding?.elementId === id) shift(pts.length - 1)
      const [ox, oy] = pts[0]
      const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1])
      return update(e, { x: ox, y: oy, points: pts.map(([px, py]) => [px - ox, py - oy]), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) })
    }
    return e
  })
}
