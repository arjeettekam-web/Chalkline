import { convertToExcalidrawElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFileData } from '@excalidraw/excalidraw/types'
import type { Seed } from '../store/db'

const CODE_FONT = 6 // Nunito

/** Fonts must be loaded before text is measured, or labels come out the wrong size. */
export async function loadCanvasFonts() {
  await Promise.all(
    ['Excalifont', 'Nunito', 'Comic Shanns', 'Cascadia', 'Liberation Sans', 'Lilita One'].map((f) =>
      document.fonts.load(`20px "${f}"`).catch(() => []),
    ),
  )
}

export async function mermaidToElements(code: string): Promise<{ elements: ExcalidrawElement[]; assets: BinaryFileData[] }> {
  const { parseMermaidToExcalidraw } = await import('@excalidraw/mermaid-to-excalidraw')
  await loadCanvasFonts()
  const { elements, files } = await parseMermaidToExcalidraw(code.trim())
  // Clean lines and a plain font, like the app's drawing defaults.
  const clean = elements.map((e) => {
    const c = { ...e, roughness: 0 } as Record<string, any>
    // Dotted arrowheads are unreadable; dashes keep the meaning.
    if (c.strokeStyle === 'dotted' && (c.type === 'arrow' || c.type === 'line')) c.strokeStyle = 'dashed'
    if (c.type === 'text') c.fontFamily = CODE_FONT
    if (c.label) c.label = { ...c.label, fontFamily: CODE_FONT }
    return c as (typeof elements)[number]
  })
  return { elements: convertToExcalidrawElements(clean), assets: Object.values(files ?? {}) }
}

export async function seedToElements(seed: Seed) {
  if ('mermaid' in seed) return mermaidToElements(seed.mermaid)
  await loadCanvasFonts()
  return { elements: convertToExcalidrawElements(seed.skeleton) as ExcalidrawElement[], assets: seed.assets ?? [] }
}

/** Picture of a Mermaid diagram, for previews. Throws with the parser's message if the code is wrong. */
export async function mermaidPreview(code: string): Promise<string> {
  const { renderAsync } = await import('pele/lazy')
  const { svg } = await renderAsync(code.trim())
  // Shown through <img>, so nothing inside the SVG can run.
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
