import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import type { MapFile } from '../src/sim/mapformat.ts'
import { World } from '../src/sim/world.ts'
import { Net, LOOP } from '../src/sim/net.ts'
import { checkMap } from '../src/sim/check.ts'
import { Rng } from '../src/sim/rng.ts'
import { Judge, run } from './tools.ts'
const city = readMap('city'),
  other = readMap('spectacles'),
  copy = (m: MapFile): MapFile => structuredClone(m),
  none = (a: string[]): void => expect(a.slice(0, 5)).toEqual([])
const clean = (j: Judge): void => {
  none(j.carsTouch)
  none(j.peopleHit)
  none(j.offRoad)
  none(j.peopleOff)
}

test('map check: both maps are sound', () => {
  for (const m of [city, other])
    none(
      checkMap(m)
        .filter(f => f.hard)
        .map(f => f.text),
    )
})
test('map check: finds what is broken', () => {
  const N = new Net(other)
  const hard = (change: (m: MapFile) => void): number => {
    const m = copy(other)
    change(m)
    return checkMap(m).filter(f => f.hard).length
  }
  expect(
    hard(m => {
      m.gates[0].road = 'nowhere'
    }),
    'gate on an unknown road',
  ).toBeGreaterThan(0)
  expect(
    hard(m => {
      m.junctions.splice(3, 1)
    }),
    'junction taken out',
  ).toBeGreaterThan(0)
  expect(
    hard(m => {
      const r = m.roads.find(r => !r.closed && !m.gates.some(g => g.road === r.id))!
      r.points = r.points.map(p => [p[0] + 25, p[1] + 25, p[2]])
    }),
    'road moved away',
  ).toBeGreaterThan(0)
  expect(
    hard(m => {
      m.buildings.push({
        id: 'block',
        name: '',
        kind: 'filler',
        height: 9,
        outline: (([x, y]) =>
          [
            [x - 4, y - 4],
            [x + 4, y - 4],
            [x + 4, y + 4],
            [x - 4, y + 4],
          ] as [number, number][])(N.pieces[40].at),
      })
    }),
    'house on the road',
  ).toBeGreaterThan(0)
  expect(
    hard(m => {
      const p = N.pieces[60].at
      m.trees.push({ at: [p[0], p[1]], kind: 'round', scale: 1 })
    }),
    'tree on the road',
  ).toBeGreaterThan(0)
})
test('piece ids: every place on every road has one, every id once, the same after a new start', () => {
  const N = new Net(city),
    M = new Net(copy(city))
  expect(new Set(N.pieces.map(p => p.id)).size).toBe(N.pieces.length)
  expect(M.pieces.map(p => p.id)).toEqual(N.pieces.map(p => p.id))
  let road = 0,
    open = 0
  for (let y = N.field.y0; y < N.field.y0 + N.field.h * 0.5; y += 0.7)
    for (let x = N.field.x0; x < N.field.x0 + N.field.w * 0.5; x += 0.7)
      if (N.field.at(x, y) > 0) {
        road++
        if (N.field.pieceAt(x, y) < 0) open++
      }
  expect(road).toBeGreaterThan(20000)
  expect(open).toBe(0)
  for (let l = 0; l < N.links; l++)
    if (N.kind[l] !== LOOP)
      for (let k = N.off[l]; k < N.off[l] + N.cnt[l]; k++) expect(N.PC[k]).toBeGreaterThanOrEqual(0)
})
test('one hour on the city map: 40 cars, 150 people, the cab on its tour', () => {
  const w = new World(city, { seed: 1 }),
    j = new Judge(w)
  run(w, 3600, j, 6)
  clean(j)
  console.log(
    `city, 1 h: no contact, longest stand ${j.longest.toFixed(0)} s (${j.longestWho}), nearest wheel to the kerb ${j.overhang.toFixed(2)} m, people seen on zebras ${j.onRoadPeople}, every company passed ${Math.min(...w.cab.passed)} to ${Math.max(...w.cab.passed)} times`,
  )
  expect(j.longest).toBeLessThan(120)
  expect(Math.min(...w.cab.passed)).toBeGreaterThan(2)
  expect(j.onRoadPeople).toBeGreaterThan(200)
  expect(w.cab.passed.length).toBe(
    city.buildings.filter(b => b.kind === 'company' && b.state !== 'free' && !b.startup).length,
  )
}, 60000)
test('another map needs no change of code: 20 minutes', () => {
  const w = new World(other, { seed: 5 }),
    j = new Judge(w)
  run(w, 1200, j, 6)
  clean(j)
  console.log(`second map: longest stand ${j.longest.toFixed(0)} s`)
  expect(j.longest).toBeLessThan(120)
  expect(Math.min(...w.cab.passed)).toBeGreaterThan(0)
}, 30000)
test('twice as many cars do not lock each other: 15 minutes with 80', () => {
  const w = new World(city, { seed: 3, cars: 80 }),
    j = new Judge(w)
  run(w, 900, j, 10)
  clean(j)
  console.log(`80 cars: longest stand ${j.longest.toFixed(0)} s`)
  expect(j.longest).toBeLessThan(200)
}, 30000)
test('same seed, same city - whatever the camera shows; and no contact when things come back into view', () => {
  const N = new Net(city),
    a = new World(city, { seed: 9, net: N }),
    b = new World(city, { seed: 9, net: N }),
    r = new Rng(4)
  a.all = true
  let shown = 0
  for (let i = 0; i < 9000; i++) {
    if (i % 90 === 0) {
      for (let p = 0; p < N.pieces.length; p++) b.visible[p] = r.next() < 0.4 ? 1 : 0
      b.frameOn = i % 180 === 0
      b.fx = r.range(-150, 150)
      b.fy = r.range(-150, 200)
      b.fw = b.fh = 120
    }
    a.step()
    b.step()
    if (i % 90 === 1)
      for (let c = 0; c < a.traffic.n; c++) {
        expect(b.traffic.s[c]).toBe(a.traffic.s[c])
        if (b.traffic.seen[c]) {
          shown++
          expect(Math.hypot(b.traffic.X[c] - a.traffic.X[c], b.traffic.Y[c] - a.traffic.Y[c])).toBeLessThan(1e-9)
        }
      }
  }
  expect(shown).toBeGreaterThan(500)
  const c = new World(city, { seed: 10, net: N })
  for (let i = 0; i < 3000; i++) c.step()
  expect(c.traffic.s[5]).not.toBe(a.traffic.s[5])
}, 30000)
