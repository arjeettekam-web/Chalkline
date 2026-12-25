import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const fixture = (name: string) => `e2e/fixtures/${name}`

/** What is stored in the browser, read straight from IndexedDB. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const q = indexedDB.open('boardwright')
      q.onsuccess = () => resolve(q.result)
    })
    const all = (store: string) =>
      new Promise<any[]>((resolve) => {
        const q = db.transaction(store).objectStore(store).getAll()
        q.onsuccess = () => resolve(q.result)
      })
    const out = { files: await all('files'), contents: await all('contents'), assets: await all('assets') }
    db.close()
    return {
      files: out.files.map((f) => ({ ...f, thumb: !!f.thumb })),
      contents: out.contents.map((c) => ({ ...c, types: c.elements.map((e: any) => e.type) })),
      assets: out.assets.length,
    }
  })

const saved = (page: Page) => expect(page.getByText('Saved in this browser')).toBeVisible()
const canvas = (page: Page) => page.locator('.canvas-pane canvas.interactive')

async function newBlankFile(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'New file' }).click()
  await expect(canvas(page)).toBeVisible()
}

// The style panel covers the left edge of the canvas once a tool is picked.
async function drawRectangle(page: Page, x = 330, y = 200) {
  const box = (await canvas(page).boundingBox())!
  await page.keyboard.press('r')
  await page.mouse.move(box.x + x, box.y + y)
  await page.mouse.down()
  await page.mouse.move(box.x + x + 160, box.y + y + 90, { steps: 4 })
  await page.mouse.up()
}

async function download(page: Page, format: string) {
  await page.getByRole('button', { name: 'Export' }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: format }).click()])
  const path = test.info().outputPath(d.suggestedFilename())
  await d.saveAs(path)
  return { name: d.suggestedFilename(), path }
}

async function importOnDashboard(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await expect(page.getByRole('heading', { name: 'All files' })).toBeVisible()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import' }).click()])
  await chooser.setFiles(file)
}

test('drawings and documents survive a reload', async ({ page }) => {
  await newBlankFile(page)
  await drawRectangle(page)
  await page.getByLabel('File name').fill('Payments flow')
  await page.getByLabel('File name').press('Enter')
  await page.getByRole('textbox', { name: 'Document' }).click()
  await page.keyboard.type('# Notes\nKeep **this**.')
  await saved(page)

  await page.reload()
  await expect(page.getByLabel('File name')).toHaveValue('Payments flow')
  await expect(page.getByRole('textbox', { name: 'Document' })).toContainText('Keep **this**.')
  const { contents, files } = await stored(page)
  expect(contents[0].types).toEqual(['rectangle'])
  expect(contents[0].doc).toBe('# Notes\nKeep **this**.')
  // Just opening a file must not count as editing it.
  await page.waitForTimeout(1500)
  expect((await stored(page)).files[0].updatedAt).toBe(files[0].updatedAt)

  await page.getByRole('button', { name: 'All files' }).click()
  await expect(page.getByRole('button', { name: 'Open Payments flow' }).locator('img')).toBeVisible()
})

test('every template opens with its diagram or document', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  const names = await page.locator('.template:not(.blank) b').allTextContents()
  expect(names.length).toBeGreaterThan(8)
  for (const name of names) {
    await page.locator('.template', { hasText: name }).click()
    await expect(page.getByLabel('File name')).toHaveValue(name)
    await expect.poll(async () => (await stored(page)).contents.some((c) => c.seed)).toBe(false)
    await expect(page.locator('.toast.error')).toHaveCount(0)
    await page.getByRole('button', { name: 'All files' }).click()
  }
  const { contents, files } = await stored(page)
  for (const c of contents) {
    const title = files.find((f) => f.id === c.id).title
    expect(c.elements.length > 0 || c.doc.length > 0, title).toBe(true)
  }
  expect(contents.filter((c) => c.elements.length > 3).length).toBe(9)
})

test('exports open again as the same drawing', async ({ page }) => {
  await page.goto('/')
  await page.locator('.template', { hasText: 'Flowchart' }).click()
  await saved(page)
  await expect.poll(async () => (await stored(page)).contents[0].elements.length).toBeGreaterThan(10)
  const original = (await stored(page)).contents[0]
  const shapes = (types: string[]) => types.filter((t) => ['rectangle', 'diamond', 'ellipse'].includes(t)).length

  const exports = [
    await download(page, 'Excalidraw'),
    await download(page, 'PNG image'),
    await download(page, 'SVG image'),
    await download(page, 'draw.io'),
  ]
  expect(exports.map((e) => e.name)).toEqual(['Flowchart.excalidraw', 'Flowchart.png', 'Flowchart.svg', 'Flowchart.drawio'])
  // Other tools read these: check the files are what their extensions say.
  expect(JSON.parse(readFileSync(exports[0].path, 'utf8'))).toMatchObject({ type: 'excalidraw', version: 2 })
  expect(readFileSync(exports[1].path).subarray(1, 4).toString()).toBe('PNG')
  expect(readFileSync(exports[3].path, 'utf8')).toContain('<mxGraphModel')

  for (const [i, file] of exports.entries()) {
    await page.goto('/')
    await importOnDashboard(page, file.path)
    await expect(canvas(page)).toBeVisible()
    await expect.poll(async () => (await stored(page)).contents.length).toBe(i + 2)
    await expect.poll(async () => (await stored(page)).contents.filter((c) => c.seed).length).toBe(0)
    const { contents } = await stored(page)
    const copy = contents.find((c) => c.id === page.url().split('/f/')[1])
    expect(shapes(copy.types), file.name).toBe(shapes(original.types))
    expect(copy.types.filter((t: string) => t === 'arrow').length, file.name).toBe(original.types.filter((t: string) => t === 'arrow').length)
  }
})

test('imports draw.io, Mermaid, Markdown and pictures', async ({ page }) => {
  await page.goto('/')
  await importOnDashboard(page, fixture('sample.drawio'))
  await expect(page.getByLabel('File name')).toHaveValue('sample')
  await expect.poll(async () => (await stored(page)).contents[0]?.types.filter((t: string) => t === 'arrow').length).toBe(1)
  expect((await stored(page)).contents[0].types.sort()).toEqual(['arrow', 'diamond', 'ellipse', 'line', 'rectangle', 'rectangle', 'text', 'text', 'text', 'text', 'text', 'text'])

  // Into the open file: Mermaid lands on the canvas, Markdown in the document, a picture as an image.
  const add = async (file: Parameters<typeof importOnDashboard>[1]) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Import' }).click()])
    await chooser.setFiles(file)
  }
  await add(fixture('hello.mmd'))
  await expect.poll(async () => (await stored(page)).contents[0].elements.length).toBeGreaterThan(15)
  await add(fixture('notes.md'))
  await expect(page.getByRole('textbox', { name: 'Document' })).toContainText('Imported notes')
  await add({ name: 'icon.png', mimeType: 'image/png', buffer: readFileSync('public/icon-192.png') })
  await expect.poll(async () => (await stored(page)).assets).toBe(1)
  expect((await stored(page)).contents[0].types).toContain('image')
  await expect(page.locator('.toast.error')).toHaveCount(0)

  // Dropping a drawing onto the canvas adds it to what is there; it never replaces it.
  const before = (await stored(page)).contents[0].elements.length
  const drawing = JSON.stringify({ type: 'excalidraw', version: 2, elements: [{ id: 'd1', type: 'ellipse', x: 0, y: 0, width: 80, height: 80 }], files: {} })
  await canvas(page).evaluate((el, json) => {
    const data = new DataTransfer()
    data.items.add(new File([json], 'dropped.excalidraw', { type: 'application/json' }))
    const r = el.getBoundingClientRect()
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: r.x + 500, clientY: r.y + 600 }))
  }, drawing)
  await expect.poll(async () => (await stored(page)).contents[0].elements.length).toBe(before + 1)
})

test('a diagram that cannot be drawn keeps its code and says why', async ({ page }) => {
  await page.goto('/')
  await importOnDashboard(page, fixture('bad.mmd'))
  await expect(page.locator('.toast.error')).toContainText('could not be drawn')
  await expect(page.getByRole('textbox', { name: 'Document' })).toContainText('B[[[ broken')
})

test('unsupported and damaged files are refused with a reason', async ({ page }) => {
  await page.goto('/')
  await importOnDashboard(page, { name: 'thing.xyz', mimeType: 'application/octet-stream', buffer: Buffer.from('??') })
  await expect(page.locator('.toast.error')).toContainText("can't open “thing.xyz”")
  await importOnDashboard(page, { name: 'cut.excalidraw', mimeType: 'application/json', buffer: Buffer.from('{"type":"excalidraw","elem') })
  await expect(page.locator('.toast.error').last()).toContainText('not valid JSON')
  expect((await stored(page)).files).toHaveLength(0)
})

test('diagram as code can be added and then edited in place', async ({ page }) => {
  await newBlankFile(page)
  await page.getByRole('button', { name: 'Diagram as code' }).click()
  await page.getByRole('textbox', { name: 'Diagram code' }).fill('flowchart LR\n  A[One] --> B[Two]')
  await expect(page.getByAltText('Diagram preview')).toBeVisible()
  await page.getByRole('button', { name: 'Add to canvas' }).click()
  await expect.poll(async () => (await stored(page)).contents[0].types.filter((t: string) => t === 'rectangle').length).toBe(2)

  // The new diagram is selected, so the dialog offers to edit it.
  await page.getByRole('button', { name: 'Diagram as code' }).click()
  await expect(page.getByRole('heading', { name: 'Edit diagram code' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Diagram code' })).toHaveValue('flowchart LR\n  A[One] --> B[Two]')
  await page.getByRole('textbox', { name: 'Diagram code' }).fill('flowchart LR\n  A[One] --> B[Two] --> C[Three]')
  await page.getByRole('button', { name: 'Update diagram' }).click()
  await expect.poll(async () => (await stored(page)).contents[0].types.filter((t: string) => t === 'rectangle').length).toBe(3)

  // Bad code is reported and cannot be added.
  await page.getByRole('button', { name: 'Diagram as code' }).click()
  await page.getByRole('textbox', { name: 'Diagram code' }).fill('flowchart LR\n  A[[[')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Update diagram' })).toBeDisabled()
})

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect(page.getByText('Ready to work offline')).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Offline. Everything still works.')).toBeVisible()
  await page.locator('.template', { hasText: 'Sequence diagram' }).click()
  await expect.poll(async () => (await stored(page)).contents[0]?.elements.length).toBeGreaterThan(10)
  const before = (await stored(page)).contents[0].types.filter((t: string) => t === 'rectangle').length
  await drawRectangle(page, 330, 560)
  await saved(page)
  await page.reload()
  await expect(page.getByLabel('File name')).toHaveValue('Sequence diagram')
  expect((await stored(page)).contents[0].types.filter((t: string) => t === 'rectangle')).toHaveLength(before + 1)
  // Text is measured with the canvas fonts, which must come from the offline cache.
  expect(await page.evaluate(() => document.fonts.check('20px Nunito'))).toBe(true)
})

test('two tabs on the same file keep each other up to date', async ({ page, context }) => {
  await newBlankFile(page)
  const other = await context.newPage()
  await other.goto(page.url())
  await expect(canvas(other)).toBeVisible()

  await drawRectangle(page, 330, 150)
  await saved(page)
  await other.bringToFront()
  await page.waitForTimeout(600)
  // The second tab draws too; its save must include the first tab's shape.
  const box = (await canvas(other).boundingBox())!
  await other.keyboard.press('o')
  await other.mouse.move(box.x + 520, box.y + 420)
  await other.mouse.down()
  await other.mouse.move(box.x + 620, box.y + 500, { steps: 4 })
  await other.mouse.up()
  await saved(other)
  expect((await stored(other)).contents[0].types.sort()).toEqual(['ellipse', 'rectangle'])

  await other.getByRole('textbox', { name: 'Document' }).click()
  await other.keyboard.type('from tab two')
  await expect(page.getByRole('textbox', { name: 'Document' })).toContainText('from tab two')
})

test('files can be organised, trashed, restored and deleted', async ({ page }) => {
  await newBlankFile(page)
  await page.getByRole('button', { name: 'All files' }).click()
  const card = page.locator('.card')
  await expect(card).toHaveCount(1)

  await page.getByRole('button', { name: 'Actions for Untitled' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Roadmap Q1')
  await page.getByRole('button', { name: 'Rename' }).click()
  await expect(card).toContainText('Roadmap Q1')

  await page.getByRole('button', { name: 'New folder' }).click()
  await page.getByRole('textbox', { name: 'Name' }).fill('Planning')
  await page.getByRole('button', { name: 'Create folder' }).click()
  await expect(page.getByText('This folder is empty.')).toBeVisible()
  await page.getByRole('button', { name: /^All files/ }).click()
  await page.getByRole('button', { name: 'Actions for Roadmap Q1' }).click()
  await page.getByRole('menuitem', { name: 'Planning' }).click()
  await page.getByRole('button', { name: /^Planning/ }).click()
  await expect(card).toHaveCount(1)

  await page.getByRole('button', { name: 'Actions for Roadmap Q1' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()
  await expect(card).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(card).toHaveCount(1)

  await page.getByRole('button', { name: 'Actions for Roadmap Q1' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()
  await page.getByRole('button', { name: /^Trash/ }).click()
  await page.getByRole('button', { name: 'Actions for Roadmap Q1' }).click()
  await page.getByRole('menuitem', { name: 'Delete forever' }).click()
  await page.getByRole('button', { name: 'Delete forever' }).click()
  await expect(page.getByText('Trash is empty.')).toBeVisible()
  const left = await stored(page)
  expect([left.files.length, left.contents.length]).toEqual([0, 0])
})

test('a full backup restores every file in another browser', async ({ page, browser }) => {
  await page.goto('/')
  await page.locator('.template', { hasText: 'State machine' }).click()
  await page.getByRole('button', { name: 'All files' }).click()
  await page.locator('.template', { hasText: 'Decision record' }).click()
  await page.getByRole('button', { name: 'All files' }).click()
  // Left before its diagram was drawn: it must still be in the backup, and be drawn when opened.
  await page.locator('.template', { hasText: 'Class diagram' }).click()
  await page.getByRole('button', { name: 'All files' }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()])

  const fresh = await (await browser.newContext()).newPage()
  await fresh.goto('/')
  await importOnDashboard(fresh, { name: d.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(await d.path()) })
  await expect(fresh.locator('.card')).toHaveCount(3)
  const [a, b] = [await stored(page), await stored(fresh)]
  expect(b.files.map((f) => f.title).sort()).toEqual(['Class diagram', 'Decision record', 'State machine'])
  expect(b.contents.map((c) => c.elements.length).sort()).toEqual(a.contents.map((c) => c.elements.length).sort())
  // Restoring the same backup twice adds nothing.
  await importOnDashboard(fresh, { name: d.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(await d.path()) })
  await expect(fresh.getByText('3 already here')).toBeVisible()
  await expect(fresh.locator('.card')).toHaveCount(3)
  for (const [i, title] of ['Class diagram', 'State machine'].entries()) {
    await fresh.getByRole('button', { name: `Open ${title}` }).click()
    await expect.poll(async () => (await stored(fresh)).contents.filter((c) => c.elements.length > 5).length).toBeGreaterThan(i)
    await fresh.getByRole('button', { name: 'All files' }).click()
  }
})

test('dark themes colour the canvas and survive a reload', async ({ page }) => {
  await newBlankFile(page)
  await page.getByRole('button', { name: 'Theme' }).click()
  await page.getByRole('menuitem', { name: 'Blueprint' }).click()
  await drawRectangle(page)
  await saved(page)
  const pixel = () =>
    page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('.canvas-pane canvas.static')!
      const shot = document.createElement('canvas')
      shot.width = shot.height = 1
      const g = shot.getContext('2d')!
      g.filter = getComputedStyle(c).filter
      g.drawImage(c, c.width - 40, c.height / 2, 1, 1, 0, 0, 1, 1)
      return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]
    })
  const near = (rgb: number[]) => rgb.every((v, i) => Math.abs(v - [0x15, 0x2c, 0x3e][i]) <= 6)
  expect(near(await pixel()), `canvas is ${await pixel()}`).toBe(true)
  // Following the theme is not a per-file background.
  expect((await stored(page)).contents[0].background).toBeNull()
  await page.reload()
  await expect(canvas(page)).toBeVisible()
  expect(near(await pixel())).toBe(true)
})

test('a file reopens at the spot and zoom where it was left', async ({ page }) => {
  await page.goto('/')
  await page.locator('.template', { hasText: 'System architecture' }).click()
  await expect.poll(async () => (await stored(page)).contents[0]?.elements.length).toBeGreaterThan(10)
  const zoom = page.getByRole('button', { name: 'Reset zoom' })
  const box = (await canvas(page).boundingBox())!
  // Zoom in, then pan away with the hand tool.
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const zoomed = await zoom.textContent()
  await page.keyboard.press('h')
  await page.mouse.move(box.x + 600, box.y + 400)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y + 250, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => (await stored(page)).contents[0].viewport).toBeTruthy()
  await page.waitForTimeout(700)
  const left = (await stored(page)).contents[0].viewport
  const edited = (await stored(page)).files[0].updatedAt

  await page.getByRole('button', { name: 'All files' }).click()
  await page.getByRole('button', { name: 'Open System architecture' }).click()
  await expect(zoom).toHaveText(zoomed!)
  await page.waitForTimeout(800)
  const after = await stored(page)
  expect(after.contents[0].viewport).toEqual(left)
  // Looking around is not an edit.
  expect(after.files[0].updatedAt).toBe(edited)
})

test('files saved under the old app name are carried over', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('No files yet.')).toBeVisible()
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const q = indexedDB.open('chalkline', 1)
        q.onupgradeneeded = () => {
          q.result.createObjectStore('files', { keyPath: 'id' })
          q.result.createObjectStore('contents', { keyPath: 'id' })
          q.result.createObjectStore('kv')
        }
        q.onsuccess = () => {
          const tx = q.result.transaction(['files', 'contents', 'kv'], 'readwrite')
          tx.objectStore('files').put({ id: 'old1', title: 'From before', folderId: null, starred: true, trashedAt: null, createdAt: 1, updatedAt: 2 })
          tx.objectStore('contents').put({ id: 'old1', doc: 'kept', elements: [], background: null, grid: false, view: 'doc' })
          tx.objectStore('kv').put([], 'library')
          tx.oncomplete = () => (q.result.close(), resolve())
        }
      }),
  )
  await page.reload()
  await page.getByRole('button', { name: 'Open From before' }).click()
  await expect(page.getByRole('textbox', { name: 'Document' })).toContainText('kept')
  expect((await page.evaluate(() => indexedDB.databases())).map((d) => d.name)).toEqual(['boardwright'])
})
