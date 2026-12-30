import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { DRIVE } from '../src/sim/cab.ts'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { Show } from '../src/show/show.ts'
import { along3 } from '../src/cam/keys.ts'
const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city)

test('stops: every company of the city has its moment, each way of the camera is calm, free of houses and never over the place it looks at', () => {
  const shown = new Set(city.visits!.flatMap(v => v.show.map(s => s.id)))
  for (const b of city.buildings)
    if ((b.kind === 'company' || b.kind === 'garage') && b.state !== 'free' && !b.startup)
      expect([...shown], b.name).toContain(b.id)
  expect(city.visits![0].show.length).toBeGreaterThan(0)
  const e = [0, 0, 0],
    l = [0, 0, 0]
  for (const v of city.visits!)
    for (const k of ['wide', 'tall'] as const) {
      const K = v[k]
      if (v.to) continue
      let yaw = NaN,
        fast = 0,
        near = 1e9
      for (let t = K[0].t; t <= K[K.length - 1].t; t += 1 / 60) {
        along3(K, t, e as never, l as never)
        expect(solid.at(e[0], e[1], e[2], 0.2), `${v.at} ${k} at ${t.toFixed(1)} s`).toBe('')
        const y = Math.atan2(l[1] - e[1], l[0] - e[0]),
          d = y - yaw
        if (!isNaN(yaw)) fast = Math.max(fast, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 60 * 57.3)
        yaw = y
        near = Math.min(near, Math.hypot(l[0] - e[0], l[1] - e[1]))
      }
      expect(fast, `${v.at} ${k}: turn`).toBeLessThan(62)
      expect(near, `${v.at} ${k}: distance`).toBeGreaterThan(12)
    }
})
test('three rounds from the bay: rocket first, all stops in every round, a round of 6 to 7.5 minutes, no person near the moving cab, never standing at a zebra', () => {
  for (const seed of [1, 4, 9]) {
    const w = new World(city, { seed, net }),
      s = new Show(w),
      r = new Rig(w, solid, s.growth),
      C = w.cab,
      T = w.traffic,
      P = w.people
    r.aspect = 16 / 9
    r.launch = q => s.forVisit(q)
    r.choose('seat')
    C.park(2.4)
    const gone = (): number => Math.min(...C.order.map(i => C.passed[i]))
    let rounds = 0,
      start = 0,
      out = '',
      least = 1e9,
      where = '',
      idle = 0,
      stood = 0
    const list: string[][] = [[]],
      mins: number[] = []
    let seen = 0
    for (let i = 0; i < 30 * 60 * 25 && rounds < 3; i++) {
      w.step()
      s.step(1 / 30, r)
      r.update(1 / 30)
      const id = r.visit?.def.at ?? ''
      if (id && id !== out) list[rounds].push(id)
      out = id
      const c = Math.cos(T.H[0]),
        q = Math.sin(T.H[0])
      if (C.speed > 0.3)
        for (let k = 0; k < P.count; k++) {
          const dx = P.X[k] - T.X[0],
            dy = P.Y[k] - T.Y[0]
          if (dx * dx + dy * dy > 900) continue
          if (net.field.at(P.X[k], P.Y[k]) < 0) continue
          seen++
          const a = Math.max(0, Math.abs(dx * c + dy * q) - 2.1),
            b = Math.max(0, Math.abs(-dx * q + dy * c) - 0.95),
            d = Math.hypot(a, b)
          if (d < least) {
            least = d
            where = `${T.X[0].toFixed(0)},${T.Y[0].toFixed(0)} at ${(i / 30).toFixed(0)} s`
          }
        }
      if (C.speed < 0.05 && !r.visit && !C.parked && !r.flying) {
        idle++
        stood = Math.max(stood, idle)
      } else idle = 0
      if (gone() > rounds) {
        rounds++
        mins.push((i / 30 - start) / 60)
        start = i / 30
        list.push([])
      }
    }
    console.log(
      `seed ${seed}: rounds ${mins.map(m => m.toFixed(2)).join(', ')} min, first stop ${list[0][0]}, nearest person on the road ${least.toFixed(2)} m from the cab's body (${where}), ${seen} times one within 30 m, longest wait in traffic ${(stood / 30).toFixed(1)} s`,
    )
    expect(rounds).toBe(3)
    expect(list[0][0]).toBe('spacex')
    for (const m of mins) {
      expect(m).toBeGreaterThan(5.5)
      expect(m).toBeLessThan(7.8) /* 7.6 before the cab pulled out softly after every stop */
    }
    for (let k = 0; k < 3; k++)
      for (const v of city.visits!) expect(list[k].concat(list[k + 1] ?? []), `round ${k + 1}`).toContain(v.at)
    expect(seen, 'people on the road near the cab: the measurement sees some').toBeGreaterThan(100)
    expect(least).toBeGreaterThan(1.5)
    expect(stood / 30).toBeLessThan(6)
  }
}, 60000)
test('the first touch ends a stop: a key, a drag, the wheel; and who steers gets no camera', () => {
  const run = (): { w: World; r: Rig; s: Show; go: (n: number) => void } => {
    const w = new World(city, { seed: 2, net }),
      s = new Show(w),
      r = new Rig(w, solid, s.growth)
    r.aspect = 16 / 9
    r.launch = q => s.forVisit(q)
    r.choose('behind')
    return {
      w,
      r,
      s,
      go: n => {
        for (let i = 0; i < n * 30; i++) {
          w.step()
          s.step(1 / 30, r)
          r.update(1 / 30)
        }
      },
    }
  }
  const a = run()
  for (let k = 0; k < 300 && !a.r.visit; k++) a.go(0.2)
  expect(a.r.visit).not.toBeNull()
  a.go(2.5)
  a.r.leave()
  expect(a.r.visit).toBeNull()
  a.go(4)
  expect(a.r.showing).toBe('behind')
  expect(a.w.cab.speed).toBeGreaterThan(1)
  const b = run()
  b.w.cab.take()
  let n = 0
  for (let k = 0; k < 600; k++) {
    b.go(0.1)
    if (b.w.cab.mode === DRIVE && b.r.visit) n++
  }
  expect(n).toBe(0)
})
