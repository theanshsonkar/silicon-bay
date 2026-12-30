import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import type { BuildingDef, MapFile, P2 } from '../src/sim/mapformat.ts'
import { World } from '../src/sim/world.ts'
import { LANE, Net } from '../src/sim/net.ts'
import { checkMap } from '../src/sim/check.ts'
import { Rig } from '../src/cam/rig.ts'
import { Sight } from '../src/cam/sight.ts'
import { Show } from '../src/show/show.ts'
import { Growth, LAND, P, PARTS, STAND, TITLE_TO } from '../src/show/growth.ts'
import { Commits } from '../src/show/commits.ts'
import { AIR, BEAT, CACTI, CYCLE, Dino, MISS } from '../src/show/dino.ts'
import { pulse } from '../src/show/beat.ts'
import { rise } from '../src/show/rise.ts'
import { Screen } from '../src/show/screen.ts'
import { centroid, wrap } from '../src/sim/geom.ts'
import { Judge } from './tools.ts'
const city = readMap('city'),
  net = new Net(city)
/** city with n companies: new ones are data only, put beside the streets where nothing stands */
function grown(n: number): MapFile {
  const F = net.field,
    add: BuildingDef[] = [],
    has = (x: number, y: number, r: number): boolean => {
      for (const b of [...city.buildings, ...add])
        for (const p of b.outline) if (Math.hypot(p[0] - x, p[1] - y) < r) return true
      return false
    }
  let have = city.buildings.filter(b => b.kind === 'company' && b.state !== 'free').length
  for (let l = 0; l < net.links && have < n; l++) {
    if (net.kind[l] !== LANE) continue
    for (let k = 20; k < net.cnt[l] - 20 && have < n; k += 14) {
      const o = net.off[l] + k,
        h = net.H[o]
      for (const d of [15, 26]) {
        const x = net.X[o] + Math.sin(h) * d,
          y = net.Y[o] - Math.cos(h) * d
        if ([-3.5, 3.5].some(a => [-3.5, 3.5].some(b => F.at(x + a, y + b) > -4.5)) || has(x, y, 11) || have >= n)
          continue
        const q = 4
        add.push({
          id: `new-${add.length}`,
          name: `New ${add.length}`,
          kind: 'company',
          state: 'company',
          outline: [
            [x - q, y - q],
            [x + q, y - q],
            [x + q, y + q],
            [x - q, y + q],
          ] as P2[],
          height: 8,
          card: { line: 'A new company.', checked: false },
          stop: { halt: false },
          chimney: { puffs: [{ icon: 'star' }] },
        })
        have++
      }
    }
  }
  const near = (t: P2): boolean =>
    add.some(b => Math.hypot(b.outline[0][0] + 4.5 - t[0], b.outline[0][1] + 4.5 - t[1]) < 9)
  return { ...city, buildings: [...city.buildings, ...add], trees: city.trees.filter(t => !near(t.at)) }
}
test('a new company by data alone: on the map, on the tour, with a card, in the opening', () => {
  const m = grown(city.buildings.filter(b => b.kind === 'company' && b.state !== 'free').length + 1),
    b = m.buildings[m.buildings.length - 1]
  expect(b.id).toBe('new-0')
  const N = new Net(m),
    i = N.stops.findIndex(s => s.building === b.id)
  expect(checkMap(m, N).filter(f => f.hard)).toEqual([])
  expect(i).toBeGreaterThanOrEqual(0)
  expect([...N.tour.stops]).toContain(i)
  const w = new World(m, { seed: 1, net: N, cars: 12, people: 30 }),
    s = new Show(w),
    g = s.growth,
    k = g.sites.findIndex(q => q.building === b.id),
    o = new Float32Array(PARTS)
  expect(k).toBeGreaterThanOrEqual(0)
  g.at(k, 0, o)
  g.at(k, STAND, o)
  expect(o[P.sign]).toBeCloseTo(1)
  expect(s.chimneys.vents.some(v => v.building === b.id)).toBe(true)
  expect(w.cab.jump(i)).toBe(true)
  for (let t = 0; t < 30 * 60 && !w.cab.passed[i]; t++) w.step()
  expect(w.cab.passed[i]).toBe(1)
})
test('100 companies: script time per picture without drawing', () => {
  const m = grown(100),
    count = m.buildings.filter(b => b.kind === 'company' && b.state !== 'free').length
  expect(count).toBe(100)
  const w = new World(m, { seed: 1, cars: 40, people: 150 }),
    s = new Show(w),
    r = new Rig(w, undefined, s.growth),
    e = new Sight()
  r.choose('behind')
  const one = (): void => {
    const n = w.advance(1 / 60)
    if (n) s.step(n / 30, r)
    r.update(1 / 60)
    e.update(w, r)
    s.chimneys.at(w.time)
    for (const f of s.flocks) f.update(w.time)
  }
  for (let i = 0; i < 1200; i++) one()
  const T: number[] = []
  for (let i = 0; i < 3600; i++) {
    const a = performance.now()
    one()
    T.push(performance.now() - a)
  }
  T.sort((a, b) => a - b)
  const mean = T.reduce((a, b) => a + b, 0) / T.length
  console.log(
    `100 companies, 40 cars, 150 people: mean ${mean.toFixed(3)} ms a picture, 95 of 100 under ${T[Math.floor(T.length * 0.95)].toFixed(3)}, 99 under ${T[Math.floor(T.length * 0.99)].toFixed(3)} ms`,
  )
  expect(mean).toBeLessThan(2)
  expect(T[Math.floor(T.length * 0.95)]).toBeLessThan(2) // the last few in a hundred depend on what else the machine does
})
test('opening: any moment can be asked for, in any order; all stands when the title stands', () => {
  const g = new Growth(city.buildings),
    a = new Float32Array(PARTS),
    b = new Float32Array(PARTS)
  for (let i = 0; i < g.sites.length; i++) {
    g.at(i, 3.3, a)
    g.at(i, 9, b)
    g.at(i, 3.3, b)
    expect([...b]).toEqual([...a])
    for (let t = -1; t < LAND + 2; t += 0.21) {
      g.at(i, t, a)
      for (const v of a) expect(Number.isFinite(v)).toBe(true)
    }
    expect(g.sites[i].start + g.sites[i].seconds).toBeLessThan(STAND)
  }
  expect(TITLE_TO).toBeLessThan(STAND)
  for (const n of [1, 2, 8, 20])
    for (let q = 0; q < n; q++) {
      expect(rise(-0.1, q, n)).toBe(0)
      expect(rise(1, q, n)).toBeCloseTo(1)
      let top = 0
      for (let u = 0; u <= 1; u += 0.002) top = Math.max(top, rise(u, q, n))
      expect(top).toBeGreaterThan(1.05)
      expect(top).toBeLessThan(1.25)
    }
  for (let u = 0; u < 1; u += 0.05)
    for (let q = 1; q < 12; q++) if (rise(u, q, 12) > 0.5) expect(rise(u, q - 1, 12)).toBeGreaterThan(0.5) // nothing hangs in the air
})
test('chimneys, commits, beat: from time alone, within their limits', () => {
  const s = new Show(new World(city, { net, cars: 2, people: 4 })),
    Z = s.chimneys
  let most = 0
  for (let t = 0; t < 120; t += 0.1) {
    Z.at(t)
    most = Math.max(most, Z.count)
  }
  expect(most).toBeLessThanOrEqual(Z.max)
  Z.at(33.3)
  const x = [...Z.X.slice(0, Z.count)]
  Z.at(80)
  Z.at(33.3)
  expect([...Z.X.slice(0, Z.count)]).toEqual(x)
  expect(Z.poke('uber', 40)).toBe(true)
  expect(Z.poke('uber', 40.5)).toBe(false)
  console.log(`bubbles at once: ${most} of ${Z.max}`)
  const c = new Commits(26, 7)
  c.at(20)
  const a = [...c.level]
  c.at(50)
  c.at(20)
  expect([...c.level]).toEqual(a)
  const n = c.added
  c.add(20)
  c.at(20.1)
  expect(c.added).toBe(n + 1)
  expect([...c.level]).toContain(5)
  for (let t = 0; t < 10; t += 0.01)
    for (let k = 0; k < 3; k++) {
      expect(pulse(t, k)).toBeGreaterThanOrEqual(0)
      expect(pulse(t, k)).toBeLessThanOrEqual(1)
    }
})
test('dinosaur: clears every cactus except the one it stops at, then clears that one too', () => {
  const d = new Dino(city.buildings.find(b => b.dino)!)
  let over = 0,
    was = false
  d.at(0)
  let last = d.up
  for (let t = 0; t < CYCLE * 3; t += 1 / 240) {
    d.at(t)
    if (d.over && !was) over++
    was = d.over
    for (let k = 0; k < CACTI; k++) if (Math.abs(d.cactus[k * 2]) < 1.2) expect(d.up).toBeGreaterThan(1.9)
    expect(Math.abs(d.up - last)).toBeLessThan(0.08)
    last = d.up
  }
  expect(over).toBe(3)
  d.at(5)
  expect(AIR * 2).toBeLessThan(BEAT)
  expect(MISS).toBeGreaterThan(1)
  expect(d.poke(BEAT * 1.5)).toBe(true)
  d.at(BEAT * 1.5 + AIR)
  expect(d.up).toBeGreaterThan(3)
})
test('eggs: founders run out, stay on the pavement, never in front of a car, and go indoors again', () => {
  const w = new World(city, { seed: 4, net }),
    e = w.eggs[0],
    P = w.people,
    j = new Judge(w)
  let runs = 0,
    was = -1,
    out = 0,
    most = 0
  const n = P.count
  for (let i = 0; i < 30 * 600; i++) {
    w.step()
    if (e.since !== was) {
      was = e.since
      runs++
    }
    if (i % 15 === 0) {
      let k = 0
      for (let g = 0; g < P.groups; g++)
        if (P.wish[g] > 2.5 && P.state[g] !== 3) {
          k++
          for (let m = 0, q = P.first[g]; m < P.size[g]; m++, q++) out++
        }
      most = Math.max(most, k)
      if (i % 60 === 0) j.look()
    }
  }
  console.log(`eggs opened ${runs} times in 10 min, at most ${most} groups running`)
  expect(P.count).toBe(n)
  expect(runs).toBeGreaterThan(10)
  expect(out).toBeGreaterThan(100)
  expect(j.peopleHit).toEqual([])
})
test('campus: waves when the cab comes near, looks after it, never twists its neck', () => {
  const w = new World(city, { seed: 1, net }),
    s = new Show(w),
    c = s.campuses[0],
    [x, y] = c.figure
  let turn = 0,
    was = 0
  for (let i = 0; i < 600; i++) {
    c.step(1 / 30, i / 30, x + 90 - i * 0.3, y - 25)
    turn = Math.max(turn, Math.abs(c.head - was) * 30)
    was = c.head
    expect(Math.abs(c.head)).toBeLessThan(1.4)
  }
  expect(turn).toBeLessThan(0.75)
  expect(c.poke(100)).toBe(true)
  c.step(1 / 30, 101.5, x, y - 20)
  expect(c.arm).toBeCloseTo(1)
})
test('screen in the cab: hello, rocket on the right side, bridge, five stars; nothing about the next stop while the visitor steers', () => {
  const w = new World(city, { seed: 1, net }),
    s = new Show(w),
    r = new Rig(w, undefined, s.growth),
    q = new Screen(w, s)
  r.launch = start => s.forVisit(start)
  r.choose('seat')
  const pages = new Set<string>(),
    one = (): void => {
      w.step()
      s.step(1 / 30, r)
      r.update(1 / 30)
      q.step(true)
      pages.add(q.page)
    }
  one()
  expect(q.page).toBe('hello')
  for (let i = 0; i < 200; i++) one()
  expect(q.page).toBe('map')
  expect(q.next).not.toBe('')
  const names = new Set<string>(),
    lines = new Set<string>()
  for (let i = 0; i < 30 * 900 && !pages.has('end'); i++) {
    one()
    if (q.passing) names.add(q.passing)
    lines.add(q.line)
  }
  expect([...pages].sort()).toEqual(['bridge', 'end', 'hello', 'map', 'rocket'])
  for (const b of city.buildings) if (b.kind === 'company' && b.state !== 'free') expect([...names]).toContain(b.name)
  // only checked sentences, short enough for the small screen
  const allowed = new Set(['', ...city.buildings.filter(b => b.card?.checked).map(b => b.card!.short ?? b.card!.line!)])
  for (const l of lines) expect([...allowed]).toContain(l)
  expect(lines.size).toBeGreaterThan(20)
  for (const l of lines) expect(l.split(' ').length).toBeLessThan(8)
  for (let i = 0; i < 1200 && s.launches[0].running; i++) one()
  const L = s.launches[0]
  for (let i = 0; i < 400; i++) one()
  L.start(w.time)
  one()
  const a = wrap(Math.atan2(L.y - w.cab.y, L.x - w.cab.x) - w.cab.h) * 57.3
  expect(q.page).toBe('rocket')
  expect(q.word).toBe(
    Math.abs(a) < 22 ? 'Look ahead!' : Math.abs(a) > 150 ? 'Look behind you!' : a > 0 ? 'Look left!' : 'Look right!',
  )
  for (let i = 0; i < 300; i++) one()
  w.cab.take()
  for (let i = 0; i < 20; i++) one()
  expect(q.steering).toBe(true)
  expect(q.next).toBe('')
})
test('screen in the cab: the name of a company goes about three seconds after it is out of sight, unless the cab is only just coming to its stop; and does not flicker', () => {
  const w = new World(city, { seed: 1 }),
    s = new Show(w),
    r = new Rig(w, undefined, s.growth),
    C = w.cab,
    q = new Screen(w, s)
  r.aspect = 1.6
  r.launch = z => s.forVisit(z)
  r.choose('seat')
  let old = '',
    gone = '',
    at = -99,
    long = 0,
    away = 0,
    back = 0,
    names = 0
  for (let i = 0; i < 30 * 470; i++) {
    w.step()
    s.step(1 / 30, r)
    q.step(true)
    r.update(1 / 30)
    if (q.passing !== old) {
      if (q.passing) {
        names++
        if (q.passing === gone && i / 30 - at < 1.5) back++
      } else {
        gone = old
        at = i / 30
      }
      old = q.passing
      away = 0
    }
    if (!old) continue
    const b = city.buildings.find(b => b.name === old)!,
      m = centroid(b.outline),
      d = Math.hypot(m[0] - C.x, m[1] - C.y),
      R = Math.sqrt(Math.max(...b.outline.map(p => (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2))),
      a = Math.abs(wrap(Math.atan2(m[1] - C.y, m[0] - C.x) - C.h)) - 0.5 * Math.asin(Math.min(1, R / d))
    if (a <= 1 || w.net.stops[C.order[C.goal]]?.building === b.id) away = 0
    else if (C.speed > 0.5) long = Math.max(long, (away += 1 / 30))
  }
  console.log(`${names} names in a round, longest out of sight ${long.toFixed(1)} s, come back at once ${back}`)
  expect(names).toBeGreaterThan(30)
  expect(long).toBeLessThan(3.8)
  expect(back).toBe(0)
}, 60000)
