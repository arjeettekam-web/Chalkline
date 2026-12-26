// Makes public/og.png, the picture shown when a link to Boardwright is shared.
// Run after guide:screenshots if the interface changed: node scripts/og-image.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const root = new URL('..', import.meta.url).pathname
const uri = (path, type) => `data:${type};base64,${readFileSync(root + path).toString('base64')}`
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(`<style>
  @font-face { font-family: HG; src: url(${uri('node_modules/@fontsource-variable/hanken-grotesk/files/hanken-grotesk-latin-wght-normal.woff2', 'font/woff2')}); font-weight: 100 900 }
  * { margin: 0; box-sizing: border-box } body { width: 1200px; height: 630px; overflow: hidden; background: #2456d6; color: #fff; font-family: HG; padding: 52px 60px }
  header { display: flex; align-items: center; gap: 18px; font-size: 46px; font-weight: 750; letter-spacing: -.02em } header img { width: 54px }
  p { font-size: 29px; margin-top: 14px; opacity: .94 }
  .shot { width: 1080px; margin-top: 34px; border-radius: 14px; display: block; box-shadow: 0 20px 50px #0006 }
</style><header><img src="${uri('public/icon.svg', 'image/svg+xml')}">Boardwright</header>
<p>Free online whiteboard, diagram as code, docs and 3D. No login.</p><img class="shot" src="${uri('docs/guide/img/editor-both.png', 'image/png')}">`)
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: `${root}public/og.png` })
await browser.close()
