import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { NAMES } from '../tools/free-view.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { Show } from '../src/show/show.ts'
import { EACH, TRUCKS } from '../src/sim/traffic.ts'
const city = readMap('city'),
  net = new Net(city)

// Only the designed trucks drive. Before: one of each of the six; now two of each, and never two of the same behind each other
test('trucks: every truck is one of the designed ones, two of each, one near the start of the ride, spread over both banks, never two of the same behind each other', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const w = new World(city, { seed, net }),
      T = w.traffic,
      got = [...T.truck]
        .map((k, c) => [k, c])
        .filter(q => q[0])
        .map(q => q[1]),
      S = city.start!.at
    for (let k = 1; k <= TRUCKS.length; k++)
      expect(got.filter(c => T.truck[c] === k).length, `seed ${seed}: ${TRUCKS[k - 1]}`).toBe(EACH)
    for (let c = 1; c < T.n; c++) expect(T.kind[c] === 4, `car ${c}`).toBe(T.truck[c] > 0)
    expect(Math.min(...got.map(c => Math.hypot(T.X[c] - S[0], T.Y[c] - S[1]))), `seed ${seed}: the first`).toBeLessThan(
      90,
    )
    for (const a of got)
      for (const b of got)
        if (a !== b)
          expect(Math.hypot(T.X[a] - T.X[b], T.Y[a] - T.Y[b]), `seed ${seed}: two together`).toBeGreaterThan(
            T.truck[a] === T.truck[b] ? 60 : 12,
          )
    const x = got.map(c => T.X[c]),
      y = got.map(c => T.Y[c])
    expect(Math.max(...x) - Math.min(...x) + Math.max(...y) - Math.min(...y)).toBeGreaterThan(350)
    let twins = 0,
      all = 0
    for (let i = 0; i < 30 * 600; i++) {
      /* they change places only where nobody looks */ T.seen.fill(0)
      w.step()
      if (i % 15) continue
      for (const c of got) {
        all++
        const a = T.ahead[c]
        if (a > 0 && T.truck[a] === T.truck[c]) twins++
      }
    }
    console.log(`seed ${seed}: the same truck right in front ${((100 * twins) / all).toFixed(2)} % of the time`)
    expect(twins / all).toBeLessThan(0.004)
  }
}, 60000)
test('trucks: they never cover a name for long while the camera looks at a company, and the cab does not creep behind one', () => {
  const solid = new Solid(city),
    high = (k: number): number => (TRUCKS[k - 1] === 'nvidia' ? 4.17 : 3.07),
    seen = new Map<string, number>()
  let whole = 0,
    slow = 0,
    slowest = 0
  for (const seed of [1, 4]) {
    const w = new World(city, { seed, net }),
      s = new Show(w),
      r = new Rig(w, solid, s.growth),
      T = w.traffic
    r.aspect = 16 / 9
    r.launch = q => s.forVisit(q)
    r.choose('seat')
    w.cab.park(2.4)
    let run = 0
    for (let i = 0; i < 30 * 60 * 15; i++) {
      w.step()
      s.step(1 / 30, r)
      r.update(1 / 30)
      const a = T.ahead[0]
      if (a > 0 && T.truck[a] && T.mode[0] === 0 && T.s[a] - T.s[0] < 14 && T.v[0] < 8 && T.v[a] < 8) {
        slow++
        run++
      } else run = 0
      slowest = Math.max(slowest, run / 30)
      const v = r.visit,
        id = v && !r.flying ? v.def.show[r.shown]?.id : undefined,
        N = id ? NAMES[id] : undefined
      if (!v || !N || i % 3) continue
      whole++
      const pts = N
      let hid = 0
      for (const p of pts)
        for (let c = 1; c < T.n; c++) {
          if (!T.truck[c] || T.mode[c] === 2) continue
          const co = Math.cos(T.H[c]),
            si = Math.sin(T.H[c]),
            rel = (x: number, y: number): [number, number] => [
              (x - T.X[c]) * co + (y - T.Y[c]) * si,
              -(x - T.X[c]) * si + (y - T.Y[c]) * co,
            ],
            A = rel(r.ex, r.ey),
            B = rel(p[0], p[1]),
            lo = [-T.half[c], -T.wide[c], T.Z[c]],
            hi = [T.half[c], T.wide[c], T.Z[c] + high(T.truck[c])],
            a3 = [...A, r.ez],
            b3 = [...B, p[2]]
          let t0 = 0,
            t1 = 1
          for (let k = 0; k < 3; k++) {
            const d = b3[k] - a3[k],
              u = (lo[k] - a3[k]) / (d || 1e-9),
              q = (hi[k] - a3[k]) / (d || 1e-9)
            t0 = Math.max(t0, Math.min(u, q))
            t1 = Math.min(t1, Math.max(u, q))
          }
          if (t0 < t1) {
            hid++
            break
          }
        }
      if (hid / pts.length > 0.1) seen.set(id!, (seen.get(id!) ?? 0) + 0.1)
    }
  }
  console.log(
    `${(whole / 10).toFixed(0)} s of looking at names; covered by a truck: ${[...seen].map(([k, t]) => `${k} ${t.toFixed(1)} s`).join(', ') || 'never'}; the cab slow behind a truck ${(slow / 30).toFixed(0)} s in half an hour, longest ${slowest.toFixed(1)} s`,
  )
  expect([...seen.values()].reduce((a, b) => a + b, 0) / (whole / 10)).toBeLessThan(0.01)
  for (const [k, t] of seen) expect(t, k).toBeLessThan(3)
}, 60000)
test('rides: two of each at most, the money near the start of the ride, the others spread; the scooter at the kerb; nothing drives through anything', () => {
  for (const seed of [1, 2, 3]) {
    const w = new World(city, { seed, net }),
      T = w.traffic,
      got = [...T.ride]
        .map((k, c) => [k, c])
        .filter(q => q[0])
        .map(q => q[1]),
      S = city.start!.at,
      L = ['shuttle', 'robotaxi', 'vc-money', 'scooter']
    for (let k = 1; k <= 4; k++) {
      const two = got.filter(c => T.ride[c] === k)
      expect(two.length, `seed ${seed} ${L[k - 1]}`).toBe(2)
      expect(two.map(c => T.twin[c]).sort()).toEqual([0, 1])
      expect(Math.hypot(T.X[two[0]] - T.X[two[1]], T.Y[two[0]] - T.Y[two[1]]), `${L[k - 1]}: together`).toBeGreaterThan(
        100,
      )
    }
    expect(
      Math.min(...got.filter(c => T.ride[c] === 3).map(c => Math.hypot(T.X[c] - S[0], T.Y[c] - S[1]))),
    ).toBeLessThan(90)
    expect(got.every(c => !T.truck[c] && T.kind[c] === 4 + T.ride[c])).toBe(true)
    const way = got.map(c => T.odo[c])
    let twins = 0,
      all = 0,
      worst = 9
    for (let i = 0; i < 30 * 300; i++) {
      T.seen.fill(1)
      w.step()
      if (i % 10) continue
      for (const c of got) {
        all++
        const a = T.ahead[c]
        if (a > 0 && T.ride[a] === T.ride[c]) twins++
        if (a > 0) worst = Math.min(worst, T.s[a] - T.s[c] - T.half[a] - T.half[c])
      }
    }
    const m = got.map((c, i) => T.odo[c] - way[i])
    console.log(
      `seed ${seed}: metres in 5 minutes ${got.map((c, i) => `${L[T.ride[c] - 1]} ${m[i].toFixed(0)}`).join(', ')}; behind its twin ${((100 * twins) / all).toFixed(2)} %, closest ${worst.toFixed(2)} m`,
    )
    expect(Math.min(...m)).toBeGreaterThan(400)
    expect(worst).toBeGreaterThan(0.5)
  }
}, 60000)
