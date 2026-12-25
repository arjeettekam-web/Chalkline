import { describe, expect, it } from 'vitest'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { buildModel, DEFAULT_HEIGHT, PLATE_HEIGHT } from '../src/three/model'

const el = (o: Record<string, unknown>) =>
  ({
    x: 0, y: 0, width: 100, height: 60, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', strokeWidth: 2,
    opacity: 100, boundElements: null, isDeleted: false, roundness: null, ...o,
  }) as unknown as ExcalidrawElement

const byId = <T extends { id: string }>(list: T[], id: string) => list.find((x) => x.id === id)!

describe('3D model from a drawing', () => {
  it('stands closed shapes up and leaves the rest flat', () => {
    const m = buildModel([
      el({ id: 'box', type: 'rectangle', backgroundColor: '#a5d8ff', boundElements: [{ id: 'box-t', type: 'text' }] }),
      el({ id: 'box-t', type: 'text', text: 'API', containerId: 'box', x: 30, y: 20, width: 40, height: 20, fontSize: 16, fontFamily: 6, textAlign: 'center' }),
      el({ id: 'disc', type: 'ellipse', x: 300 }),
      el({ id: 'gem', type: 'diamond', x: 600 }),
      el({ id: 'wire', type: 'arrow', x: 100, y: 30, width: 200, height: 0, points: [[0, 0], [200, 0]], endArrowhead: 'arrow', startArrowhead: null }),
      el({ id: 'note', type: 'text', text: 'hello', x: 0, y: 200, width: 50, height: 20, fontSize: 16, fontFamily: 6, textAlign: 'left', containerId: null }),
      el({ id: 'gone', type: 'rectangle', x: 900, isDeleted: true }),
    ])
    expect(m.solids.map((s) => s.id)).toEqual(['box', 'disc', 'gem'])
    expect(byId(m.solids, 'box')).toMatchObject({ height: DEFAULT_HEIGHT, lift: 0, fill: '#a5d8ff', custom: false, label: { text: 'API' } })
    expect(byId(m.solids, 'box').outline).toEqual([[0, 0], [100, 0], [100, 60], [0, 60]])
    expect(byId(m.solids, 'disc').fill).toBeNull()
    expect(byId(m.solids, 'disc').outline).toHaveLength(48)
    expect(byId(m.solids, 'gem').outline).toEqual([[650, 0], [700, 30], [650, 60], [600, 30]])
    expect(m.paths).toEqual([expect.objectContaining({ id: 'wire', points: [[100, 30], [300, 30]], endArrow: true, startArrow: false, lift: 0 })])
    // The bound text belongs to its box; only the loose text is a ground label.
    expect(m.labels.map((l) => l.id)).toEqual(['note'])
    expect(m.bounds).toMatchObject({ x: 0, y: 0, width: 700 })
  })

  it('turns a shape around other shapes into a base they stand on', () => {
    const m = buildModel([
      el({ id: 'zone', type: 'rectangle', x: 0, y: 0, width: 500, height: 300 }),
      el({ id: 'a', type: 'rectangle', x: 40, y: 60 }),
      el({ id: 'b', type: 'rectangle', x: 300, y: 60 }),
      el({ id: 'outside', type: 'rectangle', x: 700, y: 60 }),
      el({ id: 'link', type: 'arrow', x: 140, y: 90, width: 160, height: 0, points: [[0, 0], [160, 0]], endArrowhead: 'arrow' }),
      el({ id: 'title', type: 'text', text: 'Zone', x: 200, y: 10, width: 60, height: 20, fontSize: 16, fontFamily: 6, textAlign: 'center', containerId: null }),
    ])
    expect(byId(m.solids, 'zone')).toMatchObject({ height: PLATE_HEIGHT, lift: 0 })
    expect(byId(m.solids, 'a')).toMatchObject({ height: DEFAULT_HEIGHT, lift: PLATE_HEIGHT })
    expect(byId(m.solids, 'outside').lift).toBe(0)
    // Arrows and titles inside the zone rest on it, not under it.
    expect(m.paths[0].lift).toBe(PLATE_HEIGHT)
    expect(m.labels[0].lift).toBe(PLATE_HEIGHT)
  })

  it('uses heights set by hand, and children follow their base', () => {
    const m = buildModel([
      el({ id: 'zone', type: 'rectangle', x: 0, y: 0, width: 500, height: 300, customData: { solid: { height: 120, lift: 10 } } }),
      el({ id: 'a', type: 'rectangle', x: 40, y: 60 }),
      el({ id: 'tall', type: 'rectangle', x: 700, customData: { solid: { height: 9999, lift: -5 } } }),
    ])
    expect(byId(m.solids, 'zone')).toMatchObject({ height: 120, lift: 10, custom: true })
    expect(byId(m.solids, 'a').lift).toBe(130)
    // Out-of-range values are brought back into range.
    expect(byId(m.solids, 'tall')).toMatchObject({ height: 600, lift: 0 })
  })

  it('treats closed outlines as shapes and open ones as lines', () => {
    const m = buildModel([
      el({ id: 'tri', type: 'line', points: [[0, 0], [100, 0], [50, 60], [0, 0]] }),
      el({ id: 'open', type: 'line', x: 300, points: [[0, 0], [100, 0], [50, 60]] }),
    ])
    expect(m.solids.map((s) => s.id)).toEqual(['tri'])
    expect(m.solids[0].outline).toEqual([[0, 0], [100, 0], [50, 60]])
    expect(m.paths.map((p) => p.id)).toEqual(['open'])
  })

  it('turns rotated shapes', () => {
    const [s] = buildModel([el({ id: 'r', type: 'rectangle', width: 100, height: 100, angle: Math.PI / 2 })]).solids
    expect(s.outline.map(([x, y]) => [Math.round(x) + 0, Math.round(y) + 0])).toEqual([[100, 0], [100, 100], [0, 100], [0, 0]])
  })

  it('copes with an empty drawing', () => {
    expect(buildModel([])).toEqual({ solids: [], paths: [], labels: [], bounds: { x: 0, y: 0, width: 0, height: 0 } })
  })
})

describe('resizing a shape from the 3D view', () => {
  it('keeps the label centred and bound arrows attached', async () => {
    const { resizeFootprint } = await import('../src/three/resize')
    const out = resizeFootprint(
      [
        el({ id: 'box', type: 'rectangle', x: 0, y: 0, width: 100, height: 60 }),
        el({ id: 'label', type: 'text', containerId: 'box', x: 30, y: 20, width: 40, height: 20 }),
        // Leaves the right edge of the box, half-way down.
        el({ id: 'out', type: 'arrow', x: 100, y: 30, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: { elementId: 'box' }, endBinding: { elementId: 'other' } }),
        // Arrives at the left edge of the box.
        el({ id: 'in', type: 'arrow', x: -200, y: 30, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: null, endBinding: { elementId: 'box' } }),
        el({ id: 'far', type: 'rectangle', x: 500 }),
      ],
      'box',
      { x: 0, y: 0, width: 200, height: 120 },
    ) as any[]
    const get = (id: string) => out.find((e) => e.id === id)
    expect(get('box')).toMatchObject({ x: 0, y: 0, width: 200, height: 120 })
    expect(get('label')).toMatchObject({ x: 80, y: 50 })
    // The start moved out with the right edge; the far end stayed where it was.
    expect(get('out')).toMatchObject({ x: 200, y: 60, points: [[0, 0], [100, -30]], width: 100, height: 30 })
    expect(get('in')).toMatchObject({ x: -200, y: 30, points: [[0, 0], [200, 30]] })
    expect(get('far')).toMatchObject({ x: 500, width: 100 })
  })

  it('never makes a shape smaller than the minimum', async () => {
    const { resizeFootprint, MIN_SIDE } = await import('../src/three/resize')
    const [box] = resizeFootprint([el({ id: 'box', type: 'rectangle' })], 'box', { x: 0, y: 0, width: 1, height: -40 })
    expect(box).toMatchObject({ width: MIN_SIDE, height: MIN_SIDE })
  })
})

describe('moving a shape from the 3D view', () => {
  it('takes its label and the bound ends of arrows along', async () => {
    const { moveShape } = await import('../src/three/resize')
    const out = moveShape(
      [
        el({ id: 'box', type: 'rectangle', x: 0, y: 0 }),
        el({ id: 'label', type: 'text', containerId: 'box', x: 30, y: 20, width: 40, height: 20 }),
        el({ id: 'out', type: 'arrow', x: 100, y: 30, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: { elementId: 'box' }, endBinding: { elementId: 'other' } }),
        el({ id: 'other', type: 'rectangle', x: 300 }),
      ],
      'box',
      50,
      -20,
    ) as any[]
    const get = (id: string) => out.find((e) => e.id === id)
    expect(get('box')).toMatchObject({ x: 50, y: -20, width: 100 })
    expect(get('label')).toMatchObject({ x: 80, y: 0 })
    expect(get('out')).toMatchObject({ x: 150, y: 10, points: [[0, 0], [150, 20]] })
    expect(get('other')).toMatchObject({ x: 300, y: 0 })
  })
})
