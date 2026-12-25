import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { loadCanvasFonts } from '../editor/mermaid'
import { buildGroup, dispose, type Look } from './build'
import { buildModel, type Layer } from './model'

/** The model without the solids on layers that are switched off. */
const shown = (elements: readonly ExcalidrawElement[], layers: Layer[]) => {
  const off = new Set(layers.filter((l) => !l.visible).map((l) => l.id))
  const model = buildModel(elements)
  return { ...model, solids: model.solids.filter((s) => !off.has(s.layer)) }
}

/** glTF binary: opens in Blender, Windows 3D Viewer, model-viewer and most engines. Keeps colours and labels. */
export async function toGlb(elements: readonly ExcalidrawElement[], look: Look, layers: Layer[]): Promise<Blob> {
  await loadCanvasFonts()
  const group = buildGroup(shown(elements, layers), look)
  try {
    const data = (await new GLTFExporter().parseAsync(group, { binary: true })) as ArrayBuffer
    return new Blob([data], { type: 'model/gltf-binary' })
  } finally {
    dispose(group)
  }
}

/** STL for 3D printing and CAD: shapes only, no colours or text. One unit is one canvas pixel. */
export function toStl(elements: readonly ExcalidrawElement[], look: Look, layers: Layer[]): Blob {
  const group = buildGroup({ ...shown(elements, layers), labels: [] }, look)
  try {
    for (const o of [...group.children[0].children]) if (o.userData.label) o.removeFromParent()
    group.traverse((o) => o.userData.outline && (o.visible = false))
    group.updateMatrixWorld(true)
    // STL is Z-up by convention.
    group.rotation.x = Math.PI / 2
    group.updateMatrixWorld(true)
    const data = new STLExporter().parse(group, { binary: true }) as unknown as DataView
    return new Blob([data.buffer as ArrayBuffer], { type: 'model/stl' })
  } finally {
    dispose(group)
  }
}
