// draw.io / diagrams.net (.drawio, mxGraph XML) import and export.
// Covers what both tools share: boxes, ellipses, diamonds, text, connectors,
// images, groups and basic styling. Anything else falls back to a rectangle.
import type { ExcalidrawElementSkeleton } from '@excalidraw/excalidraw/data/transform'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFileData, BinaryFiles } from '@excalidraw/excalidraw/types'

export interface DrawioPage {
  name: string
  skeleton: ExcalidrawElementSkeleton[]
  assets: BinaryFileData[]
}

async function inflate(base64: string): Promise<string> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const inflater = new DecompressionStream('deflate-raw')
  const writer = inflater.writable.getWriter()
  void writer.write(bytes).catch(() => {})
  void writer.close().catch(() => {})
  try {
    return decodeURIComponent(await new Response(inflater.readable).text())
  } catch {
    throw new Error('This draw.io file is damaged and could not be unpacked.')
  }
}

const parseXml = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('This is not a valid draw.io file.')
  return doc
}

function parseStyle(style: string | null) {
  const out: Record<string, string> = {}
  for (const part of (style ?? '').split(';')) {
    if (!part) continue
    const i = part.indexOf('=')
    if (i < 0) out[part] = '1'
    else out[part.slice(0, i)] = part.slice(i + 1)
  }
  return out
}

/** draw.io labels are HTML when html=1. */
function labelText(value: string | null, html: boolean) {
  if (!value) return ''
  if (!html) return value.trim()
  const withBreaks = value.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|h\d)>/gi, '\n')
  const text = new DOMParser().parseFromString(withBreaks, 'text/html').body.textContent ?? ''
  return text.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

const color = (v: string | undefined, fallback: string) => {
  if (!v || v === 'default') return fallback
  if (v === 'none') return 'transparent'
  // light-dark(a, b): keep the light one.
  const m = /^light-dark\(([^,]+),/.exec(v)
  return m ? m[1].trim() : v
}

const ARROW_IN: Record<string, string | null> = {
  none: null, classic: 'triangle', classicThin: 'triangle', block: 'triangle', blockThin: 'triangle',
  open: 'arrow', openThin: 'arrow', oval: 'dot', diamond: 'diamond', diamondThin: 'diamond',
  ERone: 'crowfoot_one', ERmany: 'crowfoot_many', ERoneToMany: 'crowfoot_one_or_many', dash: 'bar', cross: 'bar',
}

const num = (el: Element | null | undefined, name: string) => Number(el?.getAttribute(name)) || 0

async function convertPage(model: Element, name: string): Promise<DrawioPage> {
  const cells = [...model.querySelectorAll('mxCell')]
  const byId = new Map(cells.map((c) => [c.getAttribute('id')!, c]))
  const geo = (c: Element) => [...c.children].find((n) => n.tagName === 'mxGeometry')
  // <UserObject>/<object> wrappers carry the id and label for their mxCell.
  const attr = (c: Element, n: string) => {
    const wrap = c.parentElement && /^(UserObject|object)$/.test(c.parentElement.tagName) ? c.parentElement : null
    return c.getAttribute(n) ?? wrap?.getAttribute(n === 'value' ? 'label' : n) ?? null
  }
  for (const c of cells) if (!c.getAttribute('id') && attr(c, 'id')) byId.set(attr(c, 'id')!, c)

  // A child's geometry is relative to its parent when the parent is a shape.
  const origin = (c: Element): { x: number; y: number } => {
    const parent = byId.get(c.getAttribute('parent') ?? '')
    if (!parent || parent.getAttribute('vertex') !== '1') return { x: 0, y: 0 }
    const o = origin(parent)
    return { x: o.x + num(geo(parent), 'x'), y: o.y + num(geo(parent), 'y') }
  }

  const skeleton: ExcalidrawElementSkeleton[] = []
  const assets: BinaryFileData[] = []
  const edgeLabels = new Map<string, string>()
  const groupsOf = (c: Element) => {
    const ids: string[] = []
    for (let p = byId.get(c.getAttribute('parent') ?? ''); p?.getAttribute('vertex') === '1'; p = byId.get(p.getAttribute('parent') ?? ''))
      ids.push(`g-${attr(p, 'id')}`)
    return ids
  }

  for (const c of cells) {
    const parent = byId.get(c.getAttribute('parent') ?? '')
    if (c.getAttribute('vertex') === '1' && parent?.getAttribute('edge') === '1') {
      const s = parseStyle(c.getAttribute('style'))
      const t = labelText(attr(c, 'value'), s.html === '1')
      if (t) edgeLabels.set(attr(parent, 'id')!, t)
    }
  }

  for (const c of cells) {
    const id = attr(c, 'id')!
    const g = geo(c)
    const s = parseStyle(c.getAttribute('style'))
    const text = labelText(attr(c, 'value'), s.html === '1')
    const parent = byId.get(c.getAttribute('parent') ?? '')
    const strokeStyle = s.dashed === '1' ? (s.dashPattern?.startsWith('1') ? 'dotted' : 'dashed') : 'solid'
    const common = {
      strokeColor: color(s.strokeColor, '#1e1e1e'),
      strokeWidth: Math.min(4, Math.max(1, Number(s.strokeWidth) || 1)),
      strokeStyle,
      opacity: s.opacity ? Number(s.opacity) : 100,
      roughness: s.sketch === '1' ? 1 : 0,
    } as const

    if (c.getAttribute('vertex') === '1') {
      if (parent?.getAttribute('edge') === '1' || !g) continue
      const o = origin(c)
      const box = { x: o.x + num(g, 'x'), y: o.y + num(g, 'y'), width: num(g, 'width'), height: num(g, 'height') }
      const fontSize = Number(s.fontSize) || 14
      const textColor = color(s.fontColor, '#1e1e1e')
      const groupIds = [...(c.querySelector(':scope > mxGeometry') && cells.some((k) => k.getAttribute('parent') === id && k.getAttribute('vertex') === '1') ? [`g-${id}`] : []), ...groupsOf(c)]
      const angle = ((Number(s.rotation) || 0) * Math.PI) / 180
      const shape = s.shape ?? ''

      if ('text' in s || (shape === '' && s.strokeColor === 'none' && (s.fillColor ?? 'none') === 'none' && text)) {
        skeleton.push({
          type: 'text', id, text, x: box.x, y: box.y, fontSize, strokeColor: textColor, groupIds, angle,
          fontFamily: 2, textAlign: (s.align as 'left') ?? 'center',
        } as ExcalidrawElementSkeleton)
        continue
      }
      if (shape === 'image' && s.image) {
        // draw.io writes data URIs as "data:image/png,<base64>".
        const m = /^data:(image\/[\w+.-]+)(?:;base64)?,(.*)$/.exec(s.image)
        if (m) {
          const fileId = `drawio-${id}` as BinaryFileData['id']
          assets.push({ id: fileId, mimeType: m[1] as BinaryFileData['mimeType'], dataURL: `data:${m[1]};base64,${m[2]}` as BinaryFileData['dataURL'], created: Date.now() })
          skeleton.push({ type: 'image', id, fileId, ...box, groupIds, angle, status: 'saved' } as ExcalidrawElementSkeleton)
          continue
        }
      }
      const type = 'ellipse' in s || /ellipse|circle|cloud|or$/i.test(shape) ? 'ellipse' : 'rhombus' in s || /rhombus|decision/i.test(shape) ? 'diamond' : 'rectangle'
      const fill = color(s.fillColor, 'swimlane' in s ? 'transparent' : '#ffffff')
      const container: Record<string, unknown> = {
        type, id, ...box, ...common, groupIds, angle,
        backgroundColor: fill, fillStyle: 'solid',
        roundness: type === 'rectangle' && s.rounded === '1' ? { type: 3 } : null,
      }
      if (text) {
        const isContainer = 'swimlane' in s || s.verticalAlign === 'top' || s.container === '1'
        if (isContainer) {
          // Titled containers: keep the title at the top instead of the middle.
          skeleton.push(container as ExcalidrawElementSkeleton, {
            type: 'text', id: `${id}-title`, text, fontSize, strokeColor: textColor, fontFamily: 2,
            x: box.x + 8, y: box.y + 6, groupIds: groupIds.length ? groupIds : [`g-${id}`],
          } as ExcalidrawElementSkeleton)
          if (!groupIds.length) container.groupIds = [`g-${id}`]
          continue
        }
        container.label = { text, fontSize, strokeColor: textColor, fontFamily: 2 }
      }
      skeleton.push(container as ExcalidrawElementSkeleton)
    } else if (c.getAttribute('edge') === '1') {
      const o = origin(c)
      const point = (p: Element | null | undefined) => (p ? { x: o.x + num(p, 'x'), y: o.y + num(p, 'y') } : null)
      const centre = (ref: string | null) => {
        const t = ref ? byId.get(ref) : undefined
        if (!t || !geo(t)) return null
        const to = origin(t)
        return { x: to.x + num(geo(t), 'x') + num(geo(t), 'width') / 2, y: to.y + num(geo(t), 'y') + num(geo(t), 'height') / 2 }
      }
      const source = c.getAttribute('source'), target = c.getAttribute('target')
      const way = [...(g?.querySelectorAll(':scope > Array[as=points] > mxPoint') ?? [])].map(point).filter((p) => !!p)
      const from = centre(source) ?? point(g?.querySelector(':scope > mxPoint[as=sourcePoint]'))
      const to = centre(target) ?? point(g?.querySelector(':scope > mxPoint[as=targetPoint]'))
      if (!from || !to) continue
      const pts = [from, ...way, to]
      const end = (ARROW_IN[s.endArrow ?? 'classic'] ?? (s.endArrow === 'none' ? null : 'triangle'))
      const start = ARROW_IN[s.startArrow ?? 'none'] ?? null
      const label = text || edgeLabels.get(id)
      skeleton.push({
        type: end || start ? 'arrow' : 'line', id, ...common,
        x: from.x, y: from.y,
        points: pts.map((p) => [p.x - from.x, p.y - from.y]),
        endArrowhead: end, startArrowhead: start,
        roundness: s.curved === '1' ? { type: 2 } : null,
        ...(source && byId.has(source) && (end || start) ? { start: { id: source } } : {}),
        ...(target && byId.has(target) && (end || start) ? { end: { id: target } } : {}),
        ...(label && (end || start) ? { label: { text: label, fontSize: Number(s.fontSize) || 12, fontFamily: 2 } } : {}),
      } as unknown as ExcalidrawElementSkeleton)
    }
  }
  // Arrows can only attach to shapes that exist as bindable elements.
  const bindable = new Set(skeleton.filter((e) => ['rectangle', 'ellipse', 'diamond'].includes(e.type)).map((e) => (e as { id: string }).id))
  for (const e of skeleton as Record<string, any>[]) {
    if (e.start && !bindable.has(e.start.id)) delete e.start
    if (e.end && !bindable.has(e.end.id)) delete e.end
  }
  return { name, skeleton, assets }
}

export async function importDrawio(xml: string): Promise<DrawioPage[]> {
  const doc = parseXml(xml)
  const diagrams = [...doc.querySelectorAll('diagram')]
  const pages: DrawioPage[] = []
  if (!diagrams.length) {
    const model = doc.querySelector('mxGraphModel')
    if (!model) throw new Error('This file has no draw.io diagram in it.')
    pages.push(await convertPage(model, ''))
  }
  for (const [i, d] of diagrams.entries()) {
    let model = d.querySelector('mxGraphModel')
    if (!model && d.textContent?.trim()) model = parseXml(await inflate(d.textContent.trim())).querySelector('mxGraphModel')
    if (model) pages.push(await convertPage(model, d.getAttribute('name') ?? `Page ${i + 1}`))
  }
  if (!pages.some((p) => p.skeleton.length)) throw new Error('No shapes were found in this draw.io file.')
  return pages.filter((p) => p.skeleton.length)
}

// ---------- export ----------

const ARROW_OUT: Record<string, string> = {
  arrow: 'open', triangle: 'block', triangle_outline: 'block', bar: 'dash', dot: 'oval', circle: 'oval',
  circle_outline: 'oval', diamond: 'diamond', diamond_outline: 'diamond',
  crowfoot_one: 'ERone', crowfoot_many: 'ERmany', crowfoot_one_or_many: 'ERoneToMany',
}
const OUTLINE = new Set(['triangle_outline', 'circle_outline', 'diamond_outline'])

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#xa;')
const r = (n: number) => Math.round(n * 100) / 100
const FONT: Record<number, string> = { 1: 'Comic Sans MS', 5: 'Comic Sans MS', 2: 'Helvetica', 6: 'Helvetica', 3: 'Courier New', 8: 'Courier New' }

export function exportDrawio(elements: readonly ExcalidrawElement[], files: BinaryFiles, title: string): string {
  const live = elements.filter((e) => !e.isDeleted)
  const byId = new Map(live.map((e) => [e.id, e]))
  const labelOf = (e: ExcalidrawElement) => {
    const t = e.boundElements?.map((b) => byId.get(b.id)).find((b) => b?.type === 'text')
    return t?.type === 'text' ? t : undefined
  }
  const stroke = (e: ExcalidrawElement) =>
    `strokeColor=${e.strokeColor === 'transparent' ? 'none' : e.strokeColor};strokeWidth=${e.strokeWidth};` +
    (e.strokeStyle === 'dashed' ? 'dashed=1;' : e.strokeStyle === 'dotted' ? 'dashed=1;dashPattern=1 3;' : '') +
    (e.opacity < 100 ? `opacity=${e.opacity};` : '') + (e.roughness > 0 ? 'sketch=1;curveFitting=1;jiggle=2;' : '')
  const fontStyle = (t: { fontSize: number; fontFamily: number; strokeColor: string }) =>
    `fontSize=${Math.round(t.fontSize)};fontFamily=${FONT[t.fontFamily] ?? 'Helvetica'};fontColor=${t.strokeColor};`
  const rot = (e: ExcalidrawElement) => (e.angle ? `rotation=${r((e.angle * 180) / Math.PI)};` : '')
  const geom = (e: ExcalidrawElement) => `<mxGeometry x="${r(e.x)}" y="${r(e.y)}" width="${r(e.width)}" height="${r(e.height)}" as="geometry"/>`

  const out: string[] = []
  for (const e of live) {
    const id = esc(e.id)
    const cell = (value: string, style: string) =>
      out.push(`<mxCell id="${id}" value="${esc(value)}" style="${esc(style)}" vertex="1" parent="1">${geom(e)}</mxCell>`)
    switch (e.type) {
      case 'rectangle': case 'ellipse': case 'diamond': {
        const t = labelOf(e)
        const shape = e.type === 'ellipse' ? 'ellipse;' : e.type === 'diamond' ? 'rhombus;' : `rounded=${e.roundness ? 1 : 0};`
        cell(t?.text ?? '', `${shape}whiteSpace=wrap;html=0;fillColor=${e.backgroundColor === 'transparent' ? 'none' : e.backgroundColor};${stroke(e)}${t ? fontStyle(t) : ''}${rot(e)}`)
        break
      }
      case 'frame': case 'magicframe':
        cell(e.name ?? 'Frame', `rounded=0;html=0;fillColor=none;dashed=1;strokeColor=#888888;verticalAlign=top;align=left;spacingLeft=6;fontColor=#888888;`)
        break
      case 'text':
        if (e.containerId && byId.has(e.containerId)) break
        cell(e.text, `text;html=0;whiteSpace=wrap;strokeColor=none;fillColor=none;align=${e.textAlign};verticalAlign=top;spacing=0;${fontStyle(e)}${rot(e)}`)
        break
      case 'image': {
        const f = e.fileId ? files[e.fileId] : undefined
        if (!f) break
        cell('', `shape=image;imageAspect=0;aspect=fixed;verticalLabelPosition=bottom;image=${f.dataURL.replace(';base64,', ',')};${rot(e)}`)
        break
      }
      case 'line': case 'arrow': case 'freedraw': {
        // Freehand strokes become plain polylines, thinned so the file stays small.
        const step = e.type === 'freedraw' ? Math.max(1, Math.ceil(e.points.length / 150)) : 1
        const pts = e.points.filter((_, i) => i % step === 0 || i === e.points.length - 1).map(([px, py]) => ({ x: r(e.x + px), y: r(e.y + py) }))
        if (pts.length < 2) break
        const linear = e.type !== 'freedraw' ? e : null
        const head = (a: string | null | undefined, side: 'start' | 'end') =>
          `${side}Arrow=${a ? (ARROW_OUT[a] ?? 'block') : 'none'};${a ? `${side}Fill=${OUTLINE.has(a) || a === 'arrow' ? 0 : 1};` : ''}`
        const elbow = linear && 'elbowed' in linear && linear.elbowed
        const style = `${elbow ? 'edgeStyle=orthogonalEdgeStyle;rounded=0;' : `rounded=0;${linear?.roundness || e.type === 'freedraw' ? 'curved=1;' : ''}`}html=0;${head(linear?.startArrowhead, 'start')}${head(linear?.endArrowhead, 'end')}${stroke(e)}${labelOf(e) ? fontStyle(labelOf(e)!) : ''}`
        const src = linear?.startBinding && byId.has(linear.startBinding.elementId) ? ` source="${esc(linear.startBinding.elementId)}"` : ''
        const dst = linear?.endBinding && byId.has(linear.endBinding.elementId) ? ` target="${esc(linear.endBinding.elementId)}"` : ''
        const mid = pts.slice(1, -1).map((p) => `<mxPoint x="${p.x}" y="${p.y}"/>`).join('')
        const last = pts[pts.length - 1]
        out.push(
          `<mxCell id="${id}" value="${esc(labelOf(e)?.text ?? '')}" style="${esc(style)}" edge="1" parent="1"${src}${dst}>` +
            `<mxGeometry relative="1" as="geometry"><mxPoint x="${pts[0].x}" y="${pts[0].y}" as="sourcePoint"/><mxPoint x="${last.x}" y="${last.y}" as="targetPoint"/>` +
            (mid && !elbow ? `<Array as="points">${mid}</Array>` : '') + `</mxGeometry></mxCell>`,
        )
        break
      }
    }
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<mxfile host="Boardwright"><diagram name="${esc(title)}" id="boardwright">` +
    `<mxGraphModel grid="1" gridSize="10" page="0" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${out.join('')}</root></mxGraphModel></diagram></mxfile>\n`
  )
}
