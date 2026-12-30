import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { inPoly } from '../src/sim/geom.ts'
import { SCRIPTS, Stories } from '../src/show/stories.ts'
const city = readMap('city'),
  net = new Net(city),
  S = new Stories(net)
test("small scenes: every one finds a place, nobody on the road, in a tree or in a neighbour's house", () => {
  expect(S.left).toEqual([])
  expect(new Set(S.list.map(s => s.name)).size).toBe(Object.keys(SCRIPTS).length)
  const bad = new Set<string>()
  for (const s of S.list)
    for (let t = 0; t < s.every; t += 0.1) {
      s.at(t)
      for (const a of s.actors) {
        if (a.sx < 0.02 || a.sz < 0.02 || a.z > 3) continue
        const x = s.wx(a.u, a.v),
          y = s.wy(a.u, a.v)
        if (net.field.at(x, y) > -0.6) bad.add(`${s.building} ${a.kind} on the road`)
        if (a.kind === 'person' && city.trees.some(q => Math.hypot(q.at[0] - x, q.at[1] - y) < 0.55))
          bad.add(`${s.building} ${a.kind} in a tree`)
        for (const b of city.buildings)
          if (
            b.id !== s.building &&
            Math.hypot(b.outline[0][0] - x, b.outline[0][1] - y) < 90 &&
            inPoly(b.outline, x, y)
          )
            bad.add(`${s.building} in ${b.id}`)
      }
    }
  expect([...bad]).toEqual([])
})
test('small scenes: from the time alone, no jumps while visible, the end joins the beginning', () => {
  const bad: string[] = []
  for (const s of S.list) {
    const pic = (t: number): number[] => {
        s.at(t)
        return s.actors.flatMap(a => [a.u, a.v, a.z, a.sx, a.sy, a.sz])
      },
      a = pic(7.3)
    pic(100)
    expect(pic(7.3)).toEqual(a)
    let was = pic(0)
    for (let i = 1; i <= s.every * 60 + 2; i++) {
      const now = pic(i / 60)
      for (let k = 0; k < s.actors.length; k++) {
        const q = k * 6,
          hid = (p: number[]): boolean => p[q + 3] < 0.06 || p[q + 5] < 0.06
        if (hid(was) || hid(now)) continue
        const d = Math.hypot(now[q] - was[q], now[q + 1] - was[q + 1], now[q + 2] - was[q + 2]) * 60
        if (d > 9.5)
          bad.push(`${s.building} ${s.actors[k].kind}: ${d.toFixed(1)} m/s at ${((i / 60) % s.every).toFixed(1)} s`)
      }
      was = now
    }
  }
  expect(bad.slice(0, 8)).toEqual([])
})
