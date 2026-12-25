import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { boxOfElement } from './model'

export const MIN_SIDE = 10

/** Where a shape sits on the canvas: its box, and how far it is turned about the box's centre. */
export interface Placement {
  x: number
  y: number
  width: number
  height: number
  angle: number
}

type Patch = Record<string, unknown>

const turn = (px: number, py: number, cx: number, cy: number, a: number): [number, number] => {
  const c = Math.cos(a), s = Math.sin(a)
  return [cx + (px - cx) * c - (py - cy) * s, cy + (px - cx) * s + (py - cy) * c]
}

/**
 * Moves, resizes or turns a shape and keeps what is attached to it in step: its label
 * stays centred and turns with it, and the ends of arrows bound to it follow its edges.
 * `update` makes the changed copy of an element (the canvas needs its own, to track versions).
 */
export function place<E extends ExcalidrawElement>(
  elements: readonly E[],
  id: string,
  target: Placement,
  update: (e: E, patch: Patch) => E = (e, patch) => ({ ...e, ...patch }),
): E[] {
  const shape = elements.find((e) => e.id === id)
  if (!shape) return [...elements]
  const from: Placement = { ...boxOfElement(shape), angle: shape.angle }
  const to = { ...target, width: Math.max(MIN_SIDE, target.width), height: Math.max(MIN_SIDE, target.height) }
  const c0 = [from.x + from.width / 2, from.y + from.height / 2], c1 = [to.x + to.width / 2, to.y + to.height / 2]
  /** Where a point that kept its place on the old shape lands on the new one. */
  const carry = (px: number, py: number): [number, number] => {
    const [ux, uy] = turn(px, py, c0[0], c0[1], -from.angle)
    const nx = to.x + ((ux - from.x) / (from.width || 1)) * to.width
    const ny = to.y + ((uy - from.y) / (from.height || 1)) * to.height
    return turn(nx, ny, c1[0], c1[1], to.angle)
  }

  return elements.map((e) => {
    if (e.isDeleted) return e
    if (e.id === id) {
      if (!('points' in e)) return update(e, to)
      // Outlines are made of points, which stretch with the box. They are placed by their first point.
      const points = e.points.map(([px, py]) => [(px / (from.width || 1)) * to.width, (py / (from.height || 1)) * to.height])
      const left = Math.min(...points.map((p) => p[0])), top = Math.min(...points.map((p) => p[1]))
      return update(e, { ...to, x: to.x - left, y: to.y - top, points })
    }
    if (e.type === 'text' && e.containerId === id) return update(e, { x: c1[0] - e.width / 2, y: c1[1] - e.height / 2, angle: to.angle })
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
