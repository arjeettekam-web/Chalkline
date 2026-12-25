import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The guide ships with the app, so it has to keep up with it. These checks fail the build
// when a release forgets the guide, rather than leaving users with out-of-date help.
const dir = 'docs/guide'
const pages = readdirSync(dir).filter((f) => f.endsWith('.md'))
const read = (f: string) => readFileSync(`${dir}/${f}`, 'utf8')
const registry = readFileSync('src/docs/pages.ts', 'utf8')
const ids = [...registry.matchAll(/\['([\w-]+)', '([\w.-]+\.md)'\]/g)].map((m) => ({ id: m[1], file: m[2] }))
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

describe('the user guide', () => {
  it("describes the version being released: What's new starts with it", () => {
    const first = /^## (\d+\.\d+\.\d+)/m.exec(read('changelog.md'))?.[1]
    expect(first, `Add a "## ${version}" section at the top of docs/guide/changelog.md`).toBe(version)
  })

  it('lists every page file, and every listed page exists', () => {
    expect(ids.map((p) => p.file).sort()).toEqual([...pages].sort())
  })

  it('has no broken pictures', () => {
    for (const f of pages)
      for (const [, src] of read(f).matchAll(/!\[[^\]]*\]\(([^)]+)\)/g))
        if (!/^[a-z]+:/i.test(src)) expect(existsSync(`${dir}/${src}`), `${f} shows ${src}`).toBe(true)
  })

  it('has no broken links between pages', () => {
    const headings = new Map(ids.map(({ id, file }) => [id, [...read(file).matchAll(/^#{2,3} (.+)$/gm)].map((m) => slug(m[1]))]))
    for (const f of pages)
      for (const [, page, heading] of read(f).matchAll(/\]\(#\/([\w-]+)(?:\/([\w-]+))?\)/g)) {
        expect(headings.has(page), `${f} links to the page "${page}"`).toBe(true)
        if (heading) expect(headings.get(page), `${f} links to "${page}/${heading}"`).toContain(heading)
      }
  })

  it("only marks features as new in versions that have a What's new entry", () => {
    const released = [...read('changelog.md').matchAll(/^## (\d+\.\d+\.\d+)/gm)].map((m) => m[1])
    for (const f of pages) for (const [, v] of read(f).matchAll(/\{since (\d+\.\d+\.\d+)\}/g)) expect(released, `${f} says "since ${v}"`).toContain(v)
  })
})
