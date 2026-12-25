// Builds the three.js objects for a model. Used by the 3D view and by the exporters.
import * as THREE from 'three'
import { afterDarkFilter } from '../themes'
import type { Label, Model } from './model'

export interface Look {
  dark: boolean
  /** Colour for shapes the drawing leaves unfilled. */
  blank: string
}

const FONTS: Record<number, string> = {
  1: 'Virgil', 2: 'Helvetica, Arial, sans-serif', 3: 'Cascadia', 5: 'Excalifont', 6: 'Nunito', 7: '"Lilita One"', 8: '"Comic Shanns"',
}

/** A drawing colour as it should look in this theme (dark themes show drawings through a filter). */
export function themed(color: string, look: Look): THREE.Color {
  const c = new THREE.Color()
  try {
    c.setStyle(color)
  } catch {
    c.set('#888888')
  }
  return look.dark ? c.setStyle(afterDarkFilter(`#${c.getHexString()}`)) : c
}

function labelMesh(l: Label, y: number, look: Look): THREE.Mesh {
  const scale = 3
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(2, Math.ceil(l.width * scale))
  canvas.height = Math.max(2, Math.ceil(l.height * scale))
  const g = canvas.getContext('2d')!
  g.scale(scale, scale)
  g.font = `${l.fontSize}px ${FONTS[l.fontFamily] ?? 'sans-serif'}, sans-serif`
  g.fillStyle = `#${themed(l.color, look).getHexString()}`
  g.textBaseline = 'middle'
  g.textAlign = l.textAlign === 'right' ? 'right' : l.textAlign === 'left' ? 'left' : 'center'
  const lines = l.text.split('\n')
  const lineHeight = l.height / lines.length
  const x = g.textAlign === 'right' ? l.width : g.textAlign === 'left' ? 0 : l.width / 2
  lines.forEach((line, i) => g.fillText(line, x, lineHeight * (i + 0.5)))

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(l.width, l.height).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  )
  mesh.position.set(l.cx, y, l.cy)
  mesh.rotation.y = -l.angle
  mesh.renderOrder = 2
  mesh.userData.label = true
  return mesh
}

/**
 * The model as three.js objects: X and Z are the drawing's x and y, Y is up.
 * The drawing's centre (or `origin`, to keep the model still while it is edited) is moved to the origin.
 */
export function buildGroup(model: Model, look: Look, origin?: { x: number; y: number }): THREE.Group {
  const root = new THREE.Group()
  const group = new THREE.Group()
  const o = origin ?? { x: model.bounds.x + model.bounds.width / 2, y: model.bounds.y + model.bounds.height / 2 }
  group.position.set(-o.x, 0, -o.y)
  root.add(group)

  for (const s of model.solids) {
    // Drawn in the XY plane and stood up, so the extrusion points along +Y.
    const shape = new THREE.Shape(s.outline.map(([x, y]) => new THREE.Vector2(x, -y)))
    const h = Math.max(s.height, 0.5)
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: s.fill ? themed(s.fill, look) : new THREE.Color(look.blank),
        roughness: 0.85,
        metalness: 0,
        transparent: s.opacity < 1,
        opacity: s.opacity,
      }),
    )
    mesh.position.y = s.lift
    mesh.userData.solid = s.id
    mesh.name = s.label?.text.replace(/\s+/g, ' ') ?? s.id
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 40), new THREE.LineBasicMaterial({ color: themed(s.stroke, look) }))
    edges.userData.outline = true
    mesh.add(edges)
    group.add(mesh)
    if (s.label) {
      const label = labelMesh(s.label, s.lift + h + 0.4, look)
      label.userData.labelOf = s.id
      group.add(label)
    }
  }

  for (const p of model.paths) {
    const y = p.lift + 1.2
    const pts = p.points.map(([x, z]) => new THREE.Vector3(x, y, z))
    const material = new THREE.MeshStandardMaterial({ color: themed(p.stroke, look), roughness: 0.9 })
    const radius = Math.max(0.9, p.width * 0.75)
    const curve = new THREE.CurvePath<THREE.Vector3>()
    for (let i = 1; i < pts.length; i++) if (pts[i].distanceTo(pts[i - 1]) > 0.01) curve.add(new THREE.LineCurve3(pts[i - 1], pts[i]))
    if (!curve.curves.length) continue
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(600, curve.curves.length * 2), radius, 6), material)
    line.userData.path = p.id
    group.add(line)
    const head = (tip: THREE.Vector3, from: THREE.Vector3) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 3.2, radius * 8, 12), material)
      const dir = tip.clone().sub(from).normalize()
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
      cone.position.copy(tip).addScaledVector(dir, -radius * 4)
      group.add(cone)
    }
    const distinct = pts.filter((q, i) => i === 0 || q.distanceTo(pts[i - 1]) > 0.01)
    if (p.endArrow) head(distinct[distinct.length - 1], distinct[distinct.length - 2])
    if (p.startArrow) head(distinct[0], distinct[1])
  }

  for (const l of model.labels) group.add(labelMesh(l, l.lift + 0.4, look))
  return root
}

export function dispose(object: THREE.Object3D) {
  object.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      ;(mat as THREE.MeshBasicMaterial).map?.dispose()
      mat.dispose()
    }
  })
}
