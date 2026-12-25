import { deflateRawSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { exportDrawio, importDrawio } from '../src/formats/drawio'
import { bounds, cloneForInsert } from '../src/formats/scene'

const sample = readFileSync('e2e/fixtures/sample.drawio', 'utf8')
const byId = (list: any[], id: string) => list.find((e) => e.id === id)

describe('draw.io import', () => {
  it('reads shapes, labels, containers and connectors', async () => {
    const [page] = await importDrawio(sample)
    const s = page.skeleton as any[]
    expect(page.name).toBe('Checkout')
    expect(byId(s, 'user').type).toBe('ellipse')
    expect(byId(s, 'ok').type).toBe('diamond')
    expect(byId(s, 'note')).toMatchObject({ type: 'text', text: 'Plain note' })
    // HTML labels become plain text with line breaks.
    expect(byId(s, 'api').label.text).toBe('API\ngateway')
    expect(byId(s, 'api')).toMatchObject({ backgroundColor: '#dae8fc', strokeColor: '#6c8ebf', roundness: { type: 3 } })
    // Children are positioned relative to their container.
    expect(byId(s, 'api')).toMatchObject({ x: 360, y: 90, width: 140, height: 60 })
    expect(byId(s, 'api').groupIds).toEqual(['g-box'])
    expect(byId(s, 'box-title').text).toBe('Backend')
    expect(byId(s, 'e1')).toMatchObject({ type: 'arrow', start: { id: 'user' }, end: { id: 'api' }, label: { text: 'HTTPS' } })
    // No arrowheads: a line through its waypoint.
    expect(byId(s, 'e2')).toMatchObject({ type: 'line', strokeStyle: 'dashed' })
    expect(byId(s, 'e2').points).toHaveLength(3)
  })

  it('reads compressed diagrams', async () => {
    const model = /<mxGraphModel[\s\S]*<\/mxGraphModel>/.exec(sample)![0]
    const packed = deflateRawSync(encodeURIComponent(model)).toString('base64')
    const [page] = await importDrawio(`<mxfile><diagram name="Z">${packed}</diagram></mxfile>`)
    expect(page.skeleton).toHaveLength(8)
  })

  it('explains what is wrong with a bad file', async () => {
    await expect(importDrawio('<mxfile><diagram')).rejects.toThrow('not a valid draw.io file')
    await expect(importDrawio('<mxfile><diagram><mxGraphModel><root/></mxGraphModel></diagram></mxfile>')).rejects.toThrow('No shapes')
  })
})

const el = (o: Record<string, unknown>) =>
  ({
    x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', strokeWidth: 2,
    strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [], frameId: null, boundElements: null, isDeleted: false, roundness: null, ...o,
  }) as unknown as ExcalidrawElement

const scene = [
  el({ id: 'a', type: 'rectangle', backgroundColor: '#ffec99', boundElements: [{ id: 'a-t', type: 'text' }, { id: 'ar', type: 'arrow' }] }),
  el({ id: 'a-t', type: 'text', text: 'Start <here> & "go"', containerId: 'a', fontSize: 20, fontFamily: 6, textAlign: 'center' }),
  el({ id: 'b', type: 'diamond', x: 300, strokeStyle: 'dashed' }),
  el({ id: 'ar', type: 'arrow', x: 100, y: 25, points: [[0, 0], [200, 0]], startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' }, endArrowhead: 'arrow', startArrowhead: null }),
  el({ id: 'gone', type: 'ellipse', isDeleted: true }),
]

describe('draw.io export', () => {
  it('writes a file that imports back to the same diagram', async () => {
    const xml = exportDrawio(scene, {}, 'My "file"')
    const [page] = await importDrawio(xml)
    const s = page.skeleton as any[]
    expect(s.map((e) => e.id).sort()).toEqual(['a', 'ar', 'b'])
    expect(byId(s, 'a')).toMatchObject({ type: 'rectangle', backgroundColor: '#ffec99', width: 100, label: { text: 'Start <here> & "go"', fontSize: 20 } })
    expect(byId(s, 'b')).toMatchObject({ type: 'diamond', x: 300, strokeStyle: 'dashed' })
    expect(byId(s, 'ar')).toMatchObject({ type: 'arrow', start: { id: 'a' }, end: { id: 'b' }, endArrowhead: 'arrow' })
  })
})

describe('cloneForInsert', () => {
  it('gives copies new ids and keeps their links to each other', () => {
    const copies = cloneForInsert(scene, 10, 20) as any[]
    expect(copies).toHaveLength(4)
    const [a, text, b, arrow] = copies
    expect(new Set([...copies.map((c) => c.id), ...scene.map((e) => e.id)]).size).toBe(9)
    expect(text.containerId).toBe(a.id)
    expect(a.boundElements.map((x: any) => x.id)).toEqual([text.id, arrow.id])
    expect(arrow.startBinding.elementId).toBe(a.id)
    expect(arrow.endBinding.elementId).toBe(b.id)
    expect([a.x, a.y]).toEqual([10, 20])
  })

  it('drops links to elements that were not copied', () => {
    const [arrow] = cloneForInsert([scene[3]]) as any[]
    expect(arrow.startBinding).toBeNull()
    expect(arrow.endBinding).toBeNull()
  })

  it('measures lines by their points', () => {
    expect(bounds([scene[3]])).toEqual({ x: 100, y: 25, width: 200, height: 0 })
  })
})

describe('themes', () => {
  beforeAll(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }))
  })

  // The filter Excalidraw applies to the canvas in dark mode.
  const darkFilter = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => 0.93 - 0.86 * (parseInt(hex.slice(i, i + 2), 16) / 255))
    return [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b].map((c) => Math.round(c * 255))
  }

  it('dark canvases show the colour the theme asks for', async () => {
    const { THEMES, canvasBackground } = await import('../src/themes')
    for (const t of THEMES.filter((t) => t.dark)) {
      const want = [1, 3, 5].map((i) => parseInt(t.canvas.slice(i, i + 2), 16))
      darkFilter(canvasBackground(t)).forEach((c, i) => expect(Math.abs(c - want[i]), `${t.name} channel ${i}`).toBeLessThanOrEqual(3))
    }
  })

  it('text meets WCAG AA contrast in every theme', async () => {
    const { THEMES } = await import('../src/themes')
    const lum = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    for (const t of THEMES) {
      for (const bg of [t.bg, t.surface, t.raised, t.accentSoft]) {
        expect(ratio(t.text, bg), `${t.name} text on ${bg}`).toBeGreaterThanOrEqual(4.5)
        expect(ratio(t.muted, bg), `${t.name} muted on ${bg}`).toBeGreaterThanOrEqual(4.5)
      }
      expect(ratio(t.onAccent, t.accent), `${t.name} button`).toBeGreaterThanOrEqual(4.5)
      expect(ratio(t.accent, t.surface), `${t.name} accent`).toBeGreaterThanOrEqual(3)
    }
  })
})
