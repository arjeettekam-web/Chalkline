// The guide's pages: their order, address, source file, and how search engines should list them.
// Plain data with no imports, because the build (scripts/seo.ts) reads it too.

export interface Entry {
  /** Address: /docs/<id>/. The first page is /docs/ itself. */
  id: string
  file: string
  /** Title in search results and the browser tab. Aim for under 60 characters. */
  title: string
  /** Text under the title in search results. Aim for under 160 characters. */
  description: string
}

export const ORDER: Entry[] = [
  { id: 'start', file: '01-getting-started.md', title: 'Boardwright guide: online whiteboard, docs and 3D',
    description: 'Learn Boardwright, the free online whiteboard with diagram as code, Markdown docs and 3D. Make your first diagram in minutes, with no login.' },
  { id: 'files', file: '02-files.md', title: 'Diagram templates, folders and files – Boardwright',
    description: 'Start from free templates for system architecture, flowcharts, ER diagrams, roadmaps, PRDs and ADRs. Organise, search and back up your files.' },
  { id: 'canvas', file: '03-canvas.md', title: 'Online whiteboard canvas: draw diagrams – Boardwright',
    description: 'Draw flowcharts and architecture diagrams on an infinite canvas: shapes, arrows that stay attached, freehand, grid, zoom and pan.' },
  { id: 'document', file: '04-document.md', title: 'Markdown editor beside your diagrams – Boardwright',
    description: 'Write design docs, PRDs and ADRs in Markdown next to your diagram, with live preview, tables, task lists and Mermaid code blocks.' },
  { id: 'diagram-as-code', file: '05-diagram-as-code.md', title: 'Diagram as code: online Mermaid editor – Boardwright',
    description: 'Write Mermaid and get editable shapes, not a picture. Examples for flowcharts, sequence diagrams and ER diagrams. Free, no login.' },
  { id: '3d', file: '06-3d.md', title: 'Turn a 2D drawing into a 3D model online – Boardwright',
    description: 'Stand a 2D drawing up as a 3D model in your browser. Resize, turn, layer and combine solids, then export glTF or STL for 3D printing.' },
  { id: 'import-export', file: '07-import-export.md', title: 'Import and export draw.io, Excalidraw, SVG – Boardwright',
    description: 'Open and save draw.io, Excalidraw, Mermaid, Markdown, PNG and SVG files, and export 3D models as glTF or STL. See what each format keeps.' },
  { id: 'data', file: '08-data.md', title: 'Private, offline whiteboard: where files live – Boardwright',
    description: 'Boardwright works offline and keeps every diagram in your browser. No account and no uploads. How saving, backups and updates work.' },
  { id: 'shortcuts', file: '09-shortcuts.md', title: 'Keyboard shortcuts – Boardwright',
    description: 'Every Boardwright keyboard shortcut for the whiteboard canvas, Markdown document, diagram as code and the 3D view.' },
  { id: 'changelog', file: 'changelog.md', title: "What's new in Boardwright",
    description: 'New features and fixes in each version of Boardwright, the free online whiteboard and diagram tool.' },
]
