import { existsSync, readFileSync } from 'node:fs'
import { numbered } from '../tools/pack.ts'
import { expect, test } from 'vitest'
import { LEVELS, page, type Look } from '../tools/parts.ts'
const root = new URL('..', import.meta.url),
  want = JSON.parse(readFileSync(new URL('city/parts.json', root), 'utf8')) as Record<string, Record<string, Look>>,
  models = JSON.parse(readFileSync(new URL('city/models.json', root), 'utf8')).buildings as Record<
    string,
    { baked?: boolean; shape?: boolean; only?: string[] }
  >
const tiles = JSON.parse(readFileSync(new URL('city/blocks/tiles.json', root), 'utf8')) as { own: string[] }
const off = (a: number[], b: number[]): number =>
    Math.max(...a.slice(0, 5).map((x, i) => Math.abs(x - b[i])), Math.abs(a[5] - b[5]) / 5),
  size = (a: number[], b: number[]): number => Math.abs(Math.log(a[6] / b[6]))
/** the moving parts whose name occurs in several companies: live_bubble, live_head, live_arm ... */
test('moving parts: every company keeps its own, also those with the same name', async () => {
  let looked = 0,
    same = 0
  const bad: string[] = []
  for (const [id, m] of Object.entries(models))
    for (const l of LEVELS) {
      const f = new URL(`city/buildings/${id}/${l}.mesh`, root)
      if (m.shape || !existsSync(f) || !want[id]?.[l]) continue
      const have = await page(f)
      for (const [name, v] of Object.entries(have)) {
        const mine =
          want[id][l][name] ??
          LEVELS.slice(0, LEVELS.indexOf(l))
            .reverse()
            .map(f => want[id][f]?.[name])
            .find(
              q => q,
            ) /* the coarse files leave small ones out; the page draws them there from the next finer one: nothing may be missing */
        looked++
        if (!mine) {
          bad.push(`${id} ${l} ${name}: the builder's file has no such part`)
          continue
        }
        const d = off(v, mine)
        if (
          d >
          (id === 'tesla' && /^live_(cab|stuck|sold)/.test(name)
            ? 0.1 /* the three moving cabs carry the shape of the present cab: decided after the model file */
            : l === 'near' || l === 'middle'
              ? 0.06
              : 0.5)
        )
          bad.push(`${id} ${l} ${name}: other colours than the builder's (${d.toFixed(2)})`)
        for (const [other, w] of Object.entries(want)) {
          const q = other !== id && w[l]?.[name]
          if (!q) continue
          same++
          if (off(q, mine) + size(q, mine) > 0.15 && off(v, q) + size(v, q) < d + size(v, mine))
            bad.push(`${id} ${l} ${name}: is the part of ${other}`)
        }
      }
      if (m.baked && l === 'near' && !tiles.own.includes(id))
        /* there a startup stands now */
        for (const n of Object.keys(want[id][l]))
          if (
            !have[n] &&
            (!m.only ||
              m.only.some(o => n.startsWith(o))) /* on a free plot the other things to choose from stay in the file */
          )
            bad.push(`${id} ${n}: missing`)
    }
  expect(bad).toEqual([])
  expect(looked).toBeGreaterThan(150)
  expect(same).toBeGreaterThan(5)
})
test('moving parts: the measured light is kept by company and part', () => {
  const first = new Map<string, number[]>(),
    light = new Map<string, Map<string, string>>()
  let n = 0
  const head = JSON.parse(readFileSync(new URL('city/blocks/city.json', root), 'utf8')) as { blocks: { id: string }[] }
  for (const b of head.blocks) {
    const d = readFileSync(new URL(`city/blocks/${b.id}.far`, root)),
      h = JSON.parse(d.toString('utf8', 4, 4 + d.readUInt32LE(0))) as {
        live: { company: string; name: string; light: number[] }[]
      }
    for (const p of h.live) {
      const k = `${p.company} ${p.name}`
      /* two pieces of one name (Microsoft's two clouds) are one part on the page: then both must have the same light */ const was =
        first.get(k)
      if (was)
        expect(
          Math.max(...was.map((x, i) => Math.abs(x - p.light[i]))),
          k + ' twice, with different light',
        ).toBeLessThan(0.03)
      else first.set(k, p.light)
      expect(
        p.light.every(x => x >= 0 && x < 3) &&
          Math.max(...p.light) > 0 /* GitHub's squares glow green: no red in their light */,
        k,
      ).toBe(true)
      n++
      let s = light.get(p.name)
      if (!s) light.set(p.name, (s = new Map()))
      s.set(p.company, p.light.join())
    }
  }
  expect(n).toBeGreaterThan(40)
  for (const [name, s] of light)
    if (s.size > 1)
      expect(new Set(s.values()).size, `${name}: ${[...s.keys()].join(' and ')} have the same light`).toBe(s.size)
})
test('two moving parts with one name: each gets a number of its own, and a number that is taken stops the packing', () => {
  const names = (...l: string[]): string[] =>
    numbered({ nodes: l.map(name => ({ name })) }).nodes.map((n: { name: string }) => n.name)
  expect(names('house', 'live_cloud', 'live_cloud', 'live_door')).toEqual([
    'house',
    'live_cloud_1',
    'live_cloud_2',
    'live_door',
  ])
  expect(names('live_cloud', 'live_cloud.001')).toEqual(['live_cloud_1', 'live_cloud_2'])
  expect(() => names('live_cloud', 'live_cloud', 'live_cloud_1')).toThrow(/one name/)
})
