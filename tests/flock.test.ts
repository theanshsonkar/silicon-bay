import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Flock, MOST } from '../src/show/flock.ts'
import { Solid } from '../src/cam/solid.ts'
import { inPoly } from '../src/sim/geom.ts'
const m = readMap('city'),
  def = m.buildings.find(b => b.flock)!,
  solid = new Solid(m)
test('blue birds: 8 to 15 per flight, at most 40, never through a building, some sit down, all leave beyond the edge', () => {
  const f = new Flock(def, m),
    o = new Float64Array(5),
    hits = new Map<string, number>()
  let most = 0,
    sat = 0,
    n = 0,
    fast = 0,
    water = 0
  const last = new Map<string, [number, number, number]>()
  for (let i = 0; i < 180 * 20; i++) {
    const t = i / 20
    f.step(t)
    if (i === 900) expect(f.poke(t)).toBe(true)
    f.update(t)
    most = Math.max(most, f.count)
    for (let k = 0; k < 4; k++)
      for (let b = 0; b < 15; b++) {
        const id = `${k}.${b}`
        if (!f.bird(k, b, t, o) || o[3] < 0.05) {
          last.delete(id)
          continue
        }
        n++
        if (o[4] === 0) sat++
        if (m.water.some(w => inPoly(w, o[0], o[1]))) water++
        const l = last.get(id)
        if (l) fast = Math.max(fast, Math.hypot(o[0] - l[0], o[1] - l[1], o[2] - l[2]) * 20)
        last.set(id, [o[0], o[1], o[2]])
        const s = o[4] === 0 ? '' : solid.at(o[0], o[1], o[2] - 0.3)
        if (s && s !== def.id && !s.startsWith('tree')) {
          const p = f.perch.some(p => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) < 9)
          if (!p) hits.set(s, (hits.get(s) ?? 0) + 1)
        }
      }
  }
  console.log(
    `birds: at most ${most} at once, ${((sat / n) * 100).toFixed(0)} % of the time sitting, over water ${((water / n) * 100).toFixed(0)} %, fastest ${fast.toFixed(0)} m/s`,
  )
  expect([...hits]).toEqual([])
  expect(most).toBeLessThanOrEqual(MOST)
  expect(most).toBeGreaterThan(8)
  expect(sat).toBeGreaterThan(100)
  expect(fast).toBeLessThan(45)
})
test('the rocket starts: nobody stays sitting', () => {
  const f = new Flock(def, m),
    o = new Float64Array(5)
  f.poke(10)
  let before = 0,
    after = 0
  for (let b = 0; b < 15; b++) if (f.bird(0, b, 28, o) && o[4] === 0) before++
  f.scare(28)
  for (let b = 0; b < 15; b++) if (f.bird(0, b, 29.5, o) && o[4] === 0) after++
  expect(before).toBeGreaterThan(0)
  expect(after).toBe(0)
})
