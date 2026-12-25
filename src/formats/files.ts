// Small helpers with no dependency on the canvas, so the dashboard stays light.

export const IMPORT_ACCEPT =
  '.excalidraw,.excalidrawlib,.drawio,.xml,.mmd,.mermaid,.md,.markdown,.txt,.json,.png,.svg,.jpg,.jpeg,.gif,.webp'

export const IMPORT_FORMATS =
  'Excalidraw (.excalidraw, .excalidrawlib), draw.io (.drawio), Mermaid (.mmd), Markdown (.md), images (PNG, SVG, JPG, GIF, WebP) and Boardwright backups'

export function pickFiles(accept = IMPORT_ACCEPT, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.onchange = () => resolve([...(input.files ?? [])])
    input.oncancel = () => resolve([])
    input.click()
  })
}

export const fileName = (title: string, ext: string) =>
  `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'Untitled'}.${ext}`

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
