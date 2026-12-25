// Takes the pictures used in the user guide (docs/guide/img), so they can be
// refreshed after the interface changes:
//
//   npm run build && npm run preview -- --port 4173 &
//   node scripts/guide-screenshots.mjs
//
// Needs Google Chrome. Uses a throwaway browser profile, so your own files are not touched.
import { chromium } from '@playwright/test'

const url = process.argv[2] ?? 'http://localhost:4173/'
const out = new URL('../docs/guide/img/', import.meta.url).pathname
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, colorScheme: 'light' })
const shot = (name, options = {}) => page.screenshot({ path: `${out}${name}.png`, ...options })
const wait = (ms) => page.waitForTimeout(ms)
const button = (name, exact = true) => page.getByRole('button', { name, exact })
const dismissToasts = async () => {
  for (const t of await page.locator('.toast .icon-btn').all()) await t.click().catch(() => {})
}
const home = () => button('All files').click()

await page.goto(url)
for (const name of ['System architecture', 'Database schema', 'Product requirements', 'Sequence diagram']) {
  await page.locator('.template', { hasText: name }).click()
  await wait(3200)
  await home()
  await wait(500)
}

// A design document beside its diagram.
await page.locator('.template', { hasText: 'Technical design' }).click()
await wait(2500)
await dismissToasts()
await page.locator('.canvas-pane canvas.interactive').click({ position: { x: 380, y: 620 } })
await page.keyboard.press('Control+a')
await button('Diagram as code', false).click()
await page.getByRole('textbox', { name: 'Diagram code' }).fill(`flowchart LR
  user([User]) --> web[Web app]
  web --> gw[API gateway]
  gw --> orders[Order service]
  gw --> auth[Auth service]
  orders --> db[(Postgres)]
  orders --> q[[Event queue]]
  q --> worker[Worker]`)
await wait(800)
await shot('code-dialog')
await button('Update diagram').click()
await wait(1200)
await page.keyboard.press('Escape')
await page.mouse.click(900, 680)
await page.keyboard.press('Shift+1')
await wait(900)
await shot('editor-both')

await button('Export', false).click()
await wait(300)
await shot('export-menu', { clip: { x: 900, y: 0, width: 380, height: 470 } })
await page.keyboard.press('Escape')
await home()
await wait(1200)
await shot('dashboard')

// The canvas with a shape selected, so the style pane is filled in.
await button('Open System architecture').click()
await wait(2200)
const canvas = await page.locator('.canvas-pane canvas.interactive').boundingBox()
// Select everything, then one click on the middle of the drawing leaves a single shape selected.
await page.mouse.click(canvas.x + canvas.width / 2 - 40, canvas.y + canvas.height / 2 + 6)
await wait(500)
await shot('canvas-tools')

// The same drawing in 3D.
await button('3D').click()
await wait(2200)
await shot('three-view')

// Built in 3D: a few solids, one selected, then two selected.
await home()
await wait(400)
await button('New file', false).click()
await page.waitForSelector('.canvas-pane canvas.interactive')
await button('3D').click()
await wait(1200)
const stage = await page.locator('.three-stage canvas').boundingBox()
const mid = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 }
const add = async (tool, dx, dy) => {
  await button(tool).click()
  await page.mouse.click(mid.x + dx, mid.y + dy)
  await wait(350)
}
await add('Add a cylinder', 190, 40)
await button('Colour #ffec99').click()
await page.getByRole('spinbutton', { name: 'Height (number)' }).fill('110')
await add('Add a prism', -230, 60)
await button('Colour #b2f2bb').click()
await add('Add a box', -20, -10)
await page.getByRole('spinbutton', { name: 'Height (number)' }).fill('70')
await page.getByRole('spinbutton', { name: 'Turn (°)' }).fill('20')
await wait(500)
await shot('three-tools')
await add('Add a box', 40, 25)
await button('Colour #ffc9c9').click()
await page.keyboard.down('Shift')
await page.mouse.click(mid.x - 75, mid.y - 30)
await page.keyboard.up('Shift')
await wait(500)
await shot('three-combine')

await browser.close()
console.log(`Guide pictures written to ${out}`)
