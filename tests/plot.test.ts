import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { faults, measure } from '../tools/plot.ts'
const root = new URL('../startups/', import.meta.url).pathname,
  big = { size: [50, 40] as [number, number], height: 13.3 },
  all = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory())
test('startups: every folder can be built on a plot', () => {
  expect(all.length).toBeGreaterThan(0)
  for (const d of all) {
    expect(d.name).toMatch(/^[a-z0-9-]+$/)
    expect(existsSync(`${root}${d.name}/startup.json`), `${d.name}: startup.json`).toBe(true)
    const s = JSON.parse(readFileSync(`${root}${d.name}/startup.json`, 'utf8'))
    expect(faults(s, `${root}${d.name}/building.glb`, big), d.name).toEqual([])
  }
})
test('startups: what does not fit is said in plain words', () => {
  const glb = root + 'sock-finder/building.glb',
    ok = { name: 'A', website: 'https://example.com', what: 'Does things.', contact: '@a' }
  expect(faults({ ...ok, website: 'javascript:alert(1)' }, glb, big)).toHaveLength(1)
  expect(faults({ ...ok, what: 'word '.repeat(13) }, glb, big)).toHaveLength(1)
  expect(faults({ ...ok, name: '' }, glb, big)).toHaveLength(1)
  expect(faults(ok, glb, { size: [15, 40], height: 13 })[0]).toMatch(/there is room for 13 x 38 m/)
  expect(faults(ok, glb, { size: [50, 40], height: 5 })[0]).toMatch(/high, at most 5 m/)
  expect(faults(ok, root + 'nothing.glb', big)).toEqual(['building.glb is missing'])
  expect(measure(glb).pictures).toBe(false)
})
