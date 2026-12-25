import { exportToBlob, exportToSvg, serializeAsJSON } from '@excalidraw/excalidraw'
import type { ExcalidrawElement, NonDeletedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { BinaryFiles } from '@excalidraw/excalidraw/types'
import { exportDrawio } from './drawio'

export interface SceneForExport {
  elements: readonly ExcalidrawElement[]
  files: BinaryFiles
  /** As stored (before the dark filter). */
  background: string
  dark: boolean
}

const live = (s: SceneForExport) => s.elements.filter((e) => !e.isDeleted) as NonDeletedExcalidrawElement[]

// Exported pictures keep the drawing inside them, so they can be imported and edited again.
const appState = (s: SceneForExport) => ({
  exportBackground: true,
  exportEmbedScene: true,
  exportWithDarkMode: s.dark,
  viewBackgroundColor: s.background,
})

export const toExcalidraw = (s: SceneForExport) =>
  new Blob([serializeAsJSON(live(s), { viewBackgroundColor: s.background }, s.files, 'local')], {
    type: 'application/vnd.excalidraw+json',
  })

export const toPng = (s: SceneForExport, scale = 2): Promise<Blob> =>
  exportToBlob({
    elements: live(s),
    files: s.files,
    appState: appState(s),
    mimeType: 'image/png',
    exportPadding: 24,
    getDimensions: (width: number, height: number) => ({ width: width * scale, height: height * scale, scale }),
  })

export const toSvg = async (s: SceneForExport) => {
  const svg: SVGSVGElement = await exportToSvg({ elements: live(s), files: s.files, appState: appState(s), exportPadding: 24 })
  return new Blob([svg.outerHTML], { type: 'image/svg+xml' })
}

export const toDrawio = (s: SceneForExport, title: string) =>
  new Blob([exportDrawio(live(s), s.files, title)], { type: 'application/xml' })

export async function thumbnail(s: SceneForExport): Promise<Blob | undefined> {
  if (!live(s).length) return undefined
  // Transparent and unfiltered: the dashboard puts it on the theme's canvas colour.
  return exportToBlob({
    elements: live(s),
    files: s.files,
    appState: { exportBackground: false, exportWithDarkMode: false },
    mimeType: 'image/png',
    exportPadding: 16,
    maxWidthOrHeight: 560,
  })
}
