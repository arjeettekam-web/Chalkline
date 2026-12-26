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
  // Zoom to fit uses the whole canvas, not a strip beside the tools.
  await canvas(page).click({ position: { x: 600, y: 650 } })
  await page.keyboard.press('Shift+1')
  await page.waitForTimeout(700)
  expect(parseInt((await zoom.textContent())!)).toBeGreaterThanOrEqual(40)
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

test('the 3D view stands shapes up, edits their height and exports models', async ({ page }) => {
  await page.goto('/')
  await page.locator('.template', { hasText: 'System architecture' }).click()
  await expect.poll(async () => (await stored(page)).contents[0]?.elements.length).toBeGreaterThan(10)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const stage = page.locator('.three-stage canvas')
  await expect(stage).toBeVisible()
  await expect(page.getByText('Click a shape to select it')).toBeVisible()
  // Something is actually drawn: the picture is not one flat colour.
  await expect
    .poll(() =>
      stage.evaluate((c: HTMLCanvasElement) => {
        const g = document.createElement('canvas').getContext('2d')!
        g.canvas.width = g.canvas.height = 64
        g.drawImage(c, 0, 0, 64, 64)
        return new Set(g.getImageData(0, 0, 64, 64).data.filter((_, i) => i % 4 === 0)).size
      }),
    )
    .toBeGreaterThan(8)

  // The camera starts above the model looking down at it, not level with the ground.
  await expect(page.getByRole('button', { name: 'Reset view' })).toBeVisible()
  const corner = await stage.evaluate((c: HTMLCanvasElement) => c.toDataURL())
  await page.getByRole('button', { name: 'Reset view' }).click()
  await page.waitForTimeout(300)
  expect(await stage.evaluate((c: HTMLCanvasElement) => c.toDataURL())).toBe(corner)

  // The model is centred, so the middle of the stage is on a shape.
  const box = (await stage.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('spinbutton', { name: 'Height (number)' }).fill('150')
  await expect.poll(async () => (await stored(page)).contents[0].elements.filter((e: any) => e.customData?.solid?.height === 150).length).toBe(1)

  await page.getByRole('button', { name: 'Automatic height' }).click()
  await expect.poll(async () => (await stored(page)).contents[0].elements.filter((e: any) => e.customData?.solid).length).toBe(0)

  // Resize by dragging the grips on the model itself.
  const picked = async () => {
    const all = (await stored(page)).contents[0].elements
    return { ...all.find((e: any) => e.id === id), label: all.find((e: any) => e.containerId === id) }
  }
  await page.getByRole('spinbutton', { name: 'Height (number)' }).fill('60')
  await expect.poll(async () => (await stored(page)).contents[0].elements.find((e: any) => e.customData?.solid)?.id).toBeTruthy()
  const id = (await stored(page)).contents[0].elements.find((e: any) => e.customData?.solid).id
  const drag = async (name: string, dx: number, dy: number) => {
    const g = (await page.getByRole('button', { name }).boundingBox())!
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2)
    await page.mouse.down()
    await page.mouse.move(g.x + g.width / 2 + dx, g.y + g.height / 2 + dy, { steps: 6 })
    await page.mouse.up()
  }
  await drag('Drag to change the height', 0, -80)
  await expect.poll(async () => (await picked()).customData.solid.height).toBeGreaterThan(100)

  const before = await picked()
  await drag('Drag the right side', 70, 25)
  await expect.poll(async () => (await picked()).width).toBeGreaterThan(before.width + 20)
  const wider = await picked()
  // Only that side moved, and the label stayed in the middle of the shape.
  expect([wider.x, wider.y, wider.height]).toEqual([before.x, before.y, before.height])
  expect(Math.abs(wider.label.x + wider.label.width / 2 - (wider.x + wider.width / 2))).toBeLessThan(1)

  await page.getByRole('spinbutton', { name: 'Depth' }).fill('90')
  await expect.poll(async () => (await picked()).height).toBe(90)

  const glb = await download(page, 'glTF')
  expect(readFileSync(glb.path).subarray(0, 4).toString()).toBe('glTF')
  const stl = readFileSync((await download(page, 'STL')).path)
  expect(stl.length).toBe(84 + 50 * stl.readUInt32LE(80))
  expect(stl.readUInt32LE(80)).toBeGreaterThan(100)

  // The file reopens in the view it was left in, and the canvas still works afterwards.
  await page.reload()
  await expect(page.locator('.three-stage canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Canvas', exact: true }).click()
  await expect(canvas(page)).toBeVisible()
  await expect(page.locator('.toast.error')).toHaveCount(0)
})

test('shapes can be made, moved, coloured and deleted in the 3D view', async ({ page }) => {
  await newBlankFile(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const stage = page.locator('.three-stage canvas')
  await expect(stage).toBeVisible()
  const box = (await stage.boundingBox())!
  const shapes = async () => (await stored(page)).contents[0].elements as any[]

  // Each tool places one shape where the ground is clicked, then hands back to selecting.
  await page.getByRole('button', { name: 'Add a box' }).click()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByRole('button', { name: 'Select and move' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Add a cylinder' }).click()
  await page.mouse.click(box.x + box.width / 2 + 260, box.y + box.height / 2 + 60)
  await expect.poll(async () => (await shapes()).map((e) => e.type).sort()).toEqual(['ellipse', 'rectangle'])
  // The new shape is selected, with its sizes ready to change.
  await expect(page.getByRole('spinbutton', { name: 'Width' })).toHaveValue('110')

  // Drag the selected cylinder across the ground.
  const before = (await shapes()).find((e) => e.type === 'ellipse')
  await page.mouse.move(box.x + box.width / 2 + 260, box.y + box.height / 2 + 55)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 150, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await shapes()).find((e) => e.type === 'ellipse').x).not.toBe(before.x)
  const after = (await shapes()).find((e) => e.type === 'ellipse')
  expect([after.width, after.height]).toEqual([before.width, before.height])

  await page.getByRole('button', { name: 'Colour #b2f2bb' }).click()
  await expect.poll(async () => (await shapes()).find((e) => e.type === 'ellipse').backgroundColor).toBe('#b2f2bb')

  await page.keyboard.press('Delete')
  await expect.poll(async () => (await shapes()).map((e) => e.type)).toEqual(['rectangle'])
  // What was made in 3D is an ordinary shape on the canvas.
  await page.getByRole('button', { name: 'Canvas', exact: true }).click()
  await expect(canvas(page)).toBeVisible()
  await expect(page.locator('.toast.error')).toHaveCount(0)
})

test('3D tools: turn, scale, opacity, layers, canvas visibility and combining', async ({ page }) => {
  await newBlankFile(page)
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const stage = page.locator('.three-stage canvas')
  await expect(stage).toBeVisible()
  const box = (await stage.boundingBox())!
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const shapes = async () => (await stored(page)).contents[0].elements as any[]
  const first = async () => (await shapes())[0]

  await page.getByRole('button', { name: 'Add a box' }).click()
  await page.mouse.click(mid.x, mid.y)
  await expect.poll(async () => (await shapes()).length).toBe(1)

  // Turn: by typing, then by dragging the turn grip.
  await page.getByRole('spinbutton', { name: 'Turn (°)' }).fill('90')
  await expect.poll(async () => (await first()).angle).toBeCloseTo(Math.PI / 2)
  const grip = (await page.getByRole('button', { name: /^Drag to turn/ }).boundingBox())!
  await page.mouse.move(grip.x + 8, grip.y + 8)
  await page.mouse.down()
  await page.mouse.move(grip.x + 90, grip.y + 50, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => Math.abs((await first()).angle - Math.PI / 2)).toBeGreaterThan(0.02)

  // A turned shape can still be resized, along its own sides.
  await page.getByRole('spinbutton', { name: 'Turn (°)' }).fill('0')
  await page.getByRole('spinbutton', { name: 'Width' }).fill('200')
  await expect.poll(async () => (await first()).width).toBe(200)

  // Scale: every dimension together, about the centre.
  const before = await first()
  await page.getByRole('spinbutton', { name: 'Scale (%)' }).fill('50')
  await page.getByRole('spinbutton', { name: 'Scale (%)' }).press('Enter')
  await expect.poll(async () => (await first()).width).toBe(100)
  const half = await first()
  expect([half.height, half.customData.solid.height]).toEqual([45, 20])
  expect(half.x + half.width / 2).toBeCloseTo(before.x + before.width / 2)

  // Opacity is the shape's own opacity, so the canvas shows it too.
  await page.getByRole('spinbutton', { name: 'Opacity (%) (number)' }).fill('40')
  await expect.poll(async () => (await first()).opacity).toBe(40)

  // Off the canvas: invisible and locked there, but the model keeps its look.
  await page.getByRole('checkbox', { name: 'Show its top view on the canvas' }).uncheck()
  await expect.poll(async () => (await first()).opacity).toBe(0)
  expect(await first()).toMatchObject({ locked: true, customData: { solid: { hidden: { opacity: 40, locked: false } } } })
  await expect(page.getByRole('spinbutton', { name: 'Opacity (%) (number)' })).toHaveValue('40')
  await page.getByRole('checkbox', { name: 'Show its top view on the canvas' }).check()
  await expect.poll(async () => (await first()).opacity).toBe(40)
  expect((await first()).locked).toBe(false)
  expect((await first()).customData.solid.hidden).toBeUndefined()

  // Combine: a second box overlapping the first, then keep only the overlap.
  // Seen from the top, the grips mark the first box's sides on screen.
  await page.getByRole('button', { name: 'Top' }).click()
  // Let the view redraw, which is when the grips are moved.
  await page.waitForTimeout(400)
  const gripAt = async (name: string) => {
    const g = (await page.getByRole('button', { name }).boundingBox())!
    return { x: g.x + g.width / 2, y: g.y + g.height / 2 }
  }
  const [left, right] = [await gripAt('Drag the left side'), await gripAt('Drag the right side')]
  await page.getByRole('button', { name: 'Add a box' }).click()
  await page.mouse.click(right.x, right.y)
  await expect.poll(async () => (await shapes()).length).toBe(2)
  await page.keyboard.down('Shift')
  await page.mouse.click(left.x + 20, left.y)
  await page.keyboard.up('Shift')
  await expect(page.getByRole('heading', { name: '2 shapes' })).toBeVisible()
  const boxes = await shapes()
  await page.getByRole('button', { name: /^Intersection/ }).click()
  await expect.poll(async () => (await shapes()).map((e) => e.type)).toEqual(['line'])
  const overlap = await first()
  // The second box was centred on the first one's right edge, so half of each remains... of the narrower one.
  expect(overlap.width).toBeLessThan(100)
  expect(overlap.customData.solid.height).toBeGreaterThan(0)
  // The piece sits inside both of the boxes it came from.
  const leftEdge = overlap.x + Math.min(...overlap.points.map((p: number[]) => p[0]))
  for (const b of boxes) expect(leftEdge).toBeGreaterThan(b.x - 0.01)

  // Layers: put the shape on a new layer, switch the layer off, and it leaves the model.
  await page.getByRole('button', { name: 'Add a layer' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Roof')
  await page.getByRole('button', { name: 'Add layer' }).click()
  await page.locator('.three-panel select').selectOption({ label: 'Roof' })
  await expect.poll(async () => (await stored(page)).contents[0].layers?.map((l: any) => l.name)).toEqual(['Layer 1', 'Roof'])
  await expect.poll(async () => (await first()).customData.solid.layer).toBeTruthy()
  await page.getByRole('button', { name: 'Hide Roof' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Width' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show Roof' }).click()

  // Display modes and a reload all leave a working view.
  await page.getByRole('button', { name: 'Wireframe' }).click()
  await page.getByRole('button', { name: 'X-ray' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'X-ray' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Hide Roof' })).toBeVisible()
  await expect(page.locator('.toast.error')).toHaveCount(0)
})

test('the user guide opens from the app, shows the current version and works offline', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect(page.getByText('Ready to work offline')).toBeVisible()
  const [guide] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Help and guide' }).click()])
  await expect(guide.getByRole('heading', { name: 'Getting started', level: 1 })).toBeVisible()
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
  await expect(guide.getByText(`Version ${version}`)).toBeVisible()

  // Every page opens, with its diagrams drawn and no missing pictures.
  const links = await guide.locator('.docs-nav a').all()
  expect(links.length).toBe(10)
  for (const link of links) {
    await link.click()
    await expect(guide.locator('article h1')).toHaveText((await link.textContent())!)
    await expect(guide.locator('pre > code.language-mermaid')).toHaveCount(0)
    await expect.poll(() => guide.locator('article img').evaluateAll((imgs) => imgs.filter((i) => (i as HTMLImageElement).complete && !(i as HTMLImageElement).naturalWidth).length)).toBe(0)
  }
  // Links inside the guide go to the right section.
  await guide.getByRole('link', { name: 'Layers', exact: true }).first().click()
  await expect(guide).toHaveURL(/\/docs\/3d\/#layers$/)
  await expect(guide.getByRole('heading', { name: 'Layers', level: 2 })).toBeInViewport()

  // From inside a file, the help button opens the page for the view on screen.
  await page.getByRole('button', { name: 'New file' }).click()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const [fromFile] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Help and guide' }).click()])
  await expect(fromFile.getByRole('heading', { name: 'The 3D view', level: 1 })).toBeVisible()

  // The guide is part of the offline copy of the app.
  await context.setOffline(true)
  await guide.reload()
  await expect(guide.getByRole('heading', { name: 'The 3D view', level: 1 })).toBeVisible()
  await expect(guide.locator('article img').first()).toBeVisible()
})

test('search engines get real pages without running any script', async ({ page, request }) => {
  const home = await (await request.get('/')).text()
  expect(home).toContain('<link rel="canonical" href="https://boardwright.cogoworld.in/"')
  expect(home).not.toContain('%SITE%')
  JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(home)![1])
  expect((await request.get('/og.png')).headers()['content-type']).toBe('image/png')
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap: https://boardwright.cogoworld.in/sitemap.xml')

  const sitemap = await (await request.get('/sitemap.xml')).text()
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
  expect(urls).toHaveLength(11)
  const titles = new Set<string>()
  for (const url of urls.slice(1)) {
    const path = new URL(url).pathname
    const html = await (await request.get(path)).text()
    expect(html, path).toContain(`<link rel="canonical" href="${url}"`)
    expect(html, path).toMatch(/<article[^>]*><h1>/)
    expect(html, path).not.toContain('<!--guide-')
    titles.add(/<title>(.*?)<\/title>/.exec(html)![1])
    for (const [, src] of html.matchAll(/(?:src|href)="(\.\.?\/[^"#]*)/g))
      expect((await request.get(new URL(src, `http://localhost:4173${path}`).pathname)).ok(), `${path} uses ${src}`).toBe(true)
  }
  expect(titles.size).toBe(10)

  // Addresses from before 0.3.1 still lead to the right place.
  await page.goto('/docs/#/3d/layers')
  await expect(page).toHaveURL(/\/docs\/3d\/#layers$/)
  await expect(page.getByRole('heading', { name: 'Layers', level: 2 })).toBeInViewport()

  // A first visit introduces the app; it goes away once there is a file.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'A free online whiteboard and diagram tool' })).toBeVisible()
  await page.getByRole('button', { name: 'New file' }).click()
  await page.getByRole('button', { name: 'All files' }).click()
  await expect(page.locator('.card')).toHaveCount(1)
  await expect(page.locator('.about')).toHaveCount(0)
})
