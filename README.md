# Boardwright

A whiteboard, a Markdown document and diagram-as-code in one file — running entirely in your browser.

No account, no server, no tracking. Files are stored in the browser you draw in, the app keeps working without a connection, and everything you make can be exported in formats other tools read.

![A Boardwright file: a design document on the left, its architecture diagram on the right](docs/screenshot.png)

Built for software engineers and product managers: architecture diagrams, sequence diagrams, schemas, roadmaps, PRDs and design docs.

**Use it now: [boardwright.cogoworld.in](https://boardwright.cogoworld.in/)**

**New here? Read the [user guide](docs/guide/01-getting-started.md).** It is also built into the app, under **Help and guide**, and works offline.

## What it does

- **Canvas** — shapes, arrows that stay attached, freehand, text, images, frames, a shape library, colours and styles. Smooth zoom and pan (pinch or Ctrl/⌘ + scroll to zoom, Space + drag to pan, Shift + 1 to fit). The canvas is [Excalidraw](https://github.com/excalidraw/excalidraw).
- **Document** — a Markdown editor beside the canvas, with a preview that renders tables, task lists and `mermaid` code blocks.
- **Diagram as code** — write [Mermaid](https://mermaid.js.org/) and get editable shapes, not a picture. Select the diagram later to change its code. Flowcharts, sequence, class, entity-relationship, state, Gantt, timeline and quadrant diagrams become shapes; other Mermaid types are placed as an image.
- **3D** — one click turns the drawing into a model: closed shapes become solids, a shape drawn around others becomes the base they stand on, arrows and text lie flat. The 3D view has its own tools:
  - add boxes, cylinders and prisms; drag to move; drag grips to resize, raise or turn; type exact sizes, angle and scale
  - colour and opacity; solid, wireframe and x-ray display
  - layers that can be switched off
  - union, intersection and subtraction of two solids
  - a per-shape switch for whether its top view shows on the canvas
  - export as glTF or STL

  Everything made there is an ordinary shape on the canvas too.
- **Templates** — system architecture, flowchart, sequence diagram, database schema, state machine, class diagram, roadmap, prioritisation matrix, PRD, technical design, decision record.
- **Files** — a dashboard with folders, stars, search, duplicate and a trash.
- **Themes** — three light and three dark, or follow the system. Drawings look the same in every theme.
- **Offline** — after the first visit the app loads and works with no connection.
- **Two tabs, one file** — edits made in one tab appear in the other instead of overwriting each other.

## Import and export

| Format | Import | Export | Notes |
| --- | :-: | :-: | --- |
| Excalidraw `.excalidraw` | ✓ | ✓ | Lossless. Also opens in excalidraw.com and the Obsidian and VS Code Excalidraw plugins. |
| Excalidraw library `.excalidrawlib` | ✓ | | Added to the shape library. |
| PNG, SVG | ✓ | ✓ | Exports carry the drawing inside them, so importing one gives back editable shapes. Any other picture is placed as an image. |
| JPG, GIF, WebP | ✓ | | Placed as an image. |
| draw.io / diagrams.net `.drawio` | ✓ | ✓ | Boxes, ellipses, diamonds, text, connectors, images, groups, colours and line styles. Other draw.io shapes arrive as rectangles; freehand strokes leave as polylines. Multi-page files become one file per page. |
| Mermaid `.mmd` | ✓ | | Becomes editable shapes. |
| glTF `.glb` | | ✓ | The 3D model with colours and labels. Opens in Blender, 3D viewers and game engines. |
| STL `.stl` | | ✓ | The 3D shapes only, for printing and CAD. One unit is one canvas pixel. |
| Markdown `.md` | ✓ | ✓ | The document. |
| Boardwright backup `.boardwright.json` | ✓ | ✓ | One file or everything: drawings, documents, images, folders. |

Import from the dashboard to make a new file, or from inside a file (or by dropping onto the canvas) to add to it.

## Your data

Files live in this browser's IndexedDB, on this device. Nothing is uploaded. That also means:

- Another browser or device does not see them. Move files with **Back up everything** and **Import**.
- Clearing site data for the page deletes them. Boardwright asks the browser for persistent storage, but a backup is the only real safety net.

## Run it locally

Needs Node 20.19 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
```

```sh
npm test           # unit tests (format converters, 3D model, themes)
npm run build      # type-check and build into dist/
npm run test:e2e   # browser tests against the build; needs Google Chrome
```

## Host it on GitHub Pages

1. Push this repository to GitHub with `main` as the default branch.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.

Every push to `main` then runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml): tests, build, deploy. The build uses relative URLs, so it works at `https://<user>.github.io/<repo>/` or on a custom domain without configuration.

### Search engines

The build writes an HTML file for every guide page, `sitemap.xml` and `robots.txt` ([`scripts/seo.ts`](scripts/seo.ts)). They name the published address, so if you host your own copy, build with `SITE_URL=https://your.address`. The home page's title, description and keywords are in [`index.html`](index.html).

### How updates reach people

A service worker caches the app (about 5 MB) on the first visit. When a new version is deployed, open tabs download it in the background and show **“A new version of Boardwright is ready — Reload”**. Nothing reloads by itself, so an update never interrupts a drawing. Tabs check for a new version when they are opened, when they regain focus and once an hour.

Two things are fetched only when first needed and then cached: the Chinese handwriting font (13 MB) and the canvas's non-English translations.

## How it is built

React, TypeScript and Vite. No backend.

```
src/
  App.tsx            routing (#/ and #/f/<id>), update prompt
  themes.ts          the six themes
  templates.ts       starter diagrams and documents
  store/db.ts        IndexedDB: files, contents, images, folders; cross-tab messages
  store/backup.ts    backup and restore
  dashboard/         file browser
  editor/            canvas, document editor, autosave, diagram-as-code dialog
  formats/           import and export; drawio.ts is the draw.io converter
  three/             3D: model.ts turns a drawing into solids, build.ts into three.js objects
  docs/              the guide viewer (the pages themselves are in docs/guide/)
tests/               unit tests
e2e/                 browser tests: persistence, round trips, offline, two tabs
```

The dashboard does not load the canvas code; that arrives when a file is opened. The 3D engine arrives when the 3D view is first opened or a model is exported. Heights are stored on the shapes themselves (`customData.solid`), so they survive an `.excalidraw` export and undo like any other edit.

## The user guide, and releasing a version

The guide is written in Markdown in [`docs/guide/`](docs/guide/) and is served by the app at `/docs/`. It is versioned with the code: the page header shows the version from `package.json`, and features carry a "New in x.y.z" badge.

When you release a version:

1. Bump `version` in `package.json`.
2. Add a `## x.y.z` section at the top of [`docs/guide/changelog.md`](docs/guide/changelog.md) saying what changed.
3. Update the pages the change touches, and mark new features with `{since x.y.z}`.
4. If the interface changed, retake the pictures: `npm run build && npm run preview -- --port 4173`, then `npm run guide:screenshots` in another terminal.

`npm test` fails if step 2 is missed, if a page links to a section or picture that does not exist, or if a `{since}` badge names a version with no changelog entry. A new page needs a line in [`src/docs/order.ts`](src/docs/order.ts), which also holds its title and description for search engines.

## Roadmap

- **3D, next steps** — solids are straight extrusions seen from above. Still to come: tilting solids off the vertical, holes through solids, revolve and taper, rounded edges, drawing free outlines and arrows inside the 3D view, snapping and stacking while moving, images as textures, and remembering the camera per file.
- Full-text search inside documents and drawings.
- More draw.io shapes; PlantUML and D2 import.
- Presentation mode from frames.

## Credits and licence

Boardwright is [MIT licensed](LICENSE). It stands on [Excalidraw](https://github.com/excalidraw/excalidraw) (canvas), [mermaid-to-excalidraw](https://github.com/excalidraw/mermaid-to-excalidraw) and [Pele](https://github.com/obsidianmd/pele) (Mermaid), [three.js](https://threejs.org/) (3D), [CodeMirror](https://codemirror.net/) (editor), [marked](https://github.com/markedjs/marked) and [DOMPurify](https://github.com/cure53/DOMPurify) (preview), [idb](https://github.com/jakearchibald/idb) and [Workbox](https://github.com/GoogleChrome/workbox) — all MIT, ISC or Apache-2.0 licensed.

Boardwright is an independent project and is not affiliated with Eraser, Excalidraw or diagrams.net.
