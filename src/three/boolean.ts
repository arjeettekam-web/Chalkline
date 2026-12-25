import { difference, intersection, union, type Geom } from 'polyclip-ts'
import type { Point, Solid } from './model'

export type BooleanOp = 'union' | 'intersect' | 'subtract'

export interface Combined {
  /** One outline per separate piece. */
  outlines: Point[][]
  height: number
  lift: number
  /** A piece had a hole in it, which an outline cannot describe; the hole was filled in. */
  filledHoles: boolean
}

/**
 * Combines two solids. Both are straight-sided, so this is their outlines combined
 * as seen from above, over the heights that the operation leaves standing.
 * Returns null when nothing is left.
 */
export function combine(a: Solid, b: Solid, op: BooleanOp): Combined | null {
  const [a0, a1, b0, b1] = [a.lift, a.lift + a.height, b.lift, b.lift + b.height]
  const levels = op === 'union' ? [Math.min(a0, b0), Math.max(a1, b1)] : op === 'intersect' ? [Math.max(a0, b0), Math.min(a1, b1)] : [a0, a1]
  // Solids on different levels do not touch: nothing in common, nothing to cut away.
  const apart = Math.max(a0, b0) >= Math.min(a1, b1)
  if (op === 'intersect' && apart) return null
  const ga: Geom = [[a.outline]], gb: Geom = [[b.outline]]
  const result = op === 'subtract' && apart ? ga : (op === 'union' ? union : op === 'intersect' ? intersection : difference)(ga, gb)
  // The library repeats the first point at the end of each ring; outlines here do not.
  const outlines = result
    .map(([outer]) => (sameSpot(outer[0], outer[outer.length - 1]) ? outer.slice(0, -1) : outer) as Point[])
    .filter((o) => o.length >= 3)
  if (!outlines.length) return null
  return { outlines, height: levels[1] - levels[0], lift: levels[0], filledHoles: result.some((poly) => poly.length > 1) }
}

const sameSpot = (p: readonly number[], q: readonly number[]) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9
