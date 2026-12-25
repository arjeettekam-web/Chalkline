// Excalidraw loads its canvas fonts at runtime. Serving them ourselves is what
// makes the app work offline (it would otherwise fall back to a CDN).
import { cpSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const to = `${root}public/fonts`
rmSync(to, { recursive: true, force: true })
cpSync(`${root}node_modules/@excalidraw/excalidraw/dist/prod/fonts`, to, { recursive: true })
