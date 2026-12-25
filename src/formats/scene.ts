import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

type Mutable = Record<string, any>

/**
 * Copies elements with fresh ids, moved by (dx, dy), so they can be added to a
 * canvas that may already contain the originals.
 */
export function cloneForInsert(
  elements: readonly ExcalidrawElement[],
  dx = 0,
  dy = 0,
  customData?: Record<string, unknown>,
): ExcalidrawElement[] {
  const ids = new Map<string, string>()
  const groups = new Map<string, string>()
  const fresh = (map: Map<string, string>, id: string) => {
    if (!map.has(id)) map.set(id, crypto.randomUUID())
    return map.get(id)!
  }
  const live = elements.filter((e) => !e.isDeleted)
  for (const e of live) fresh(ids, e.id)
  const ref = (id: string | null | undefined) => (id && ids.get(id)) || null
  const binding = (b: Mutable | null | undefined) => (b && ids.has(b.elementId) ? { ...b, elementId: ids.get(b.elementId) } : null)

  return live.map((e) => {
    const c: Mutable = {
      ...e,
      id: ids.get(e.id),
      x: e.x + dx,
      y: e.y + dy,
      index: null,
      groupIds: e.groupIds.map((g) => fresh(groups, g)),
      frameId: ref(e.frameId),
      boundElements: e.boundElements?.filter((b) => ids.has(b.id)).map((b) => ({ ...b, id: ids.get(b.id)! })) ?? null,
    }
    if ('containerId' in e) c.containerId = ref(e.containerId)
    if ('startBinding' in e) {
      c.startBinding = binding(e.startBinding)
      c.endBinding = binding(e.endBinding)
    }
    if (customData) c.customData = { ...e.customData, ...customData }
    return c as ExcalidrawElement
  })
}

export function bounds(elements: readonly ExcalidrawElement[]) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
  for (const e of elements) {
    const pts: readonly (readonly number[])[] = 'points' in e && e.points.length ? e.points : [[0, 0], [e.width, e.height]]
    for (const [px, py] of pts) {
      x1 = Math.min(x1, e.x + px); y1 = Math.min(y1, e.y + py)
      x2 = Math.max(x2, e.x + px); y2 = Math.max(y2, e.y + py)
    }
  }
  return elements.length ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } : { x: 0, y: 0, width: 0, height: 0 }
}
