import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { BACK, DRIVE, JUMP, TOUR } from '../src/sim/cab.ts'
import { Rng } from '../src/sim/rng.ts'
import { Judge, run } from './tools.ts'
const city = readMap('city'),
  net = new Net(city),
  none = (a: string[]): void => expect(a.slice(0, 5)).toEqual([])

test('tour: soft starting, braking and cornering; the doors stay shut at the stops', () => {
  const w = new World(city, { seed: 2, net }),
    C = w.cab,
    T = w.traffic
  let acc = 0,
    brake = 0,
    side = 0,
    jerk = 0,
    la = 0,
    halts = 0,
    was = 0
  const speeds: number[] = []
  for (let i = 0; i < 30 * 900; i++) {
    w.step()
    const a = T.a[0]
    acc = Math.max(acc, a)
    brake = Math.min(brake, a)
    side = Math.max(side, Math.abs(C.yawRate * C.speed))
    if (i > 2) jerk = Math.max(jerk, Math.abs(a - la) * 30)
    la = a
    if (C.door > 0.01) expect(T.v[0]).toBeLessThan(0.05)
    if (C.door > 0.9 && was <= 0.9) halts++
    was = C.door
    speeds.push(T.v[0])
  }
  console.log(
    `tour: speeds up with ${acc.toFixed(2)}, brakes with ${(-brake).toFixed(2)}, sideways ${side.toFixed(2)} m/s2, jerk ${jerk.toFixed(1)} m/s3, mean ${((speeds.reduce((a, b) => a + b) / speeds.length) * 3.6).toFixed(0)} km/h, ${halts} halts with doors in 15 min`,
  )
  expect(acc).toBeLessThan(3.3)
  expect(-brake).toBeLessThan(4)
  expect(side).toBeLessThan(4.5)
  expect(halts).toBe(0) // at the stops the camera goes out, nobody gets out
}, 20000)
test('the visitor drives like mad for 20 minutes: never off the road, never into anything, always finds back', () => {
  for (const seed of [1, 2]) {
    const w = new World(city, { seed, net }),
      j = new Judge(w),
      r = new Rng(seed * 77),
      C = w.cab,
      T = w.traffic,
      back: number[] = []
    let since = -1,
      moving = 0,
      n = 0,
      soft = 0,
      fade = 1
    run(w, 600, j, 2, i => {
      if (C.mode === TOUR && since >= 0) {
        back.push(i / 30 - since)
        since = -1
      }
      if (C.fade < 1 && fade === 1 && since >= 0) soft++
      fade = C.fade
      const p = i % 1500
      if (p === 300) C.take()
      if (C.mode === DRIVE) {
        n++
        if (Math.abs(T.cabV) > 0.3) moving++
        if (i % 30 === 0) {
          C.gas = r.next() < 0.8 ? 1 : r.next() < 0.5 ? -1 : 0
          C.steer = r.next() < 0.45 ? 0 : r.range(-1, 1)
          C.aiming = r.next() < 0.3
          C.aimX = T.cabX + r.range(-40, 40)
          C.aimY = T.cabY + r.range(-40, 40)
        }
      }
      if (p === 1050) {
        if (C.mode === DRIVE) since = i / 30
        C.release()
      }
    })
    console.log(
      `driving, seed ${seed}: moving ${((moving / n) * 100).toFixed(0)} % of the time, back on the tour after ${back.map(b => b.toFixed(0)).join(', ')} s, ${soft} of ${back.length} by a soft fade`,
    )
    none(j.carsTouch)
    none(j.peopleHit)
    none(j.offRoad)
    none(j.jumps)
    expect(back.length).toBeGreaterThan(8)
    expect(Math.max(...back)).toBeLessThan(25)
    expect(moving / n).toBeGreaterThan(0.6)
  }
}, 30000)
test('leaving the wheel alone for half a minute gives it back', () => {
  const w = new World(city, { seed: 4, net }),
    C = w.cab
  for (let i = 0; i < 300; i++) w.step()
  C.take()
  expect(C.mode).toBe(DRIVE)
  for (let i = 0; i < 32 * 30; i++) w.step()
  expect([BACK, TOUR, JUMP]).toContain(C.mode)
})
test('jump to every company: stands shortly before it and then passes it', () => {
  const w = new World(city, { seed: 6, net }),
    C = w.cab,
    j = new Judge(w)
  let worst = 0
  for (let s = 0; s < net.stops.length; s++) {
    const n = C.passed[s]
    expect(C.jump(s)).toBe(true)
    let t = 0
    while (C.passed[s] === n && t < 200) {
      run(w, 1, j, 6)
      t++
    }
    worst = Math.max(worst, t)
    expect(C.passed[s], net.stops[s].id).toBe(n + 1)
  }
  console.log(`jump: company passed at most ${worst} s later`)
  none(j.carsTouch)
  none(j.peopleHit)
  none(j.offRoad)
}, 30000)
test('drive there by the shortest way', () => {
  const w = new World(city, { seed: 7, net }),
    C = w.cab
  for (const s of [3, 11, 17, 6]) {
    const n = C.passed[s]
    for (let i = 0; i < 9000 && !C.driveTo(s); i++) w.step()
    let t = 0
    while (C.passed[s] === n && t < 9000) {
      w.step()
      t++
    }
    expect(C.passed[s], net.stops[s].id).toBe(n + 1)
  }
}, 20000)
test('the road ahead is told in time: the next piece is always among the announced ones', () => {
  const w = new World(city, { seed: 8, net }),
    C = w.cab,
    W = w.watch,
    r = new Rng(3)
  let changes = 0,
    missed = 0,
    last = W.now,
    known = new Set<number>()
  for (let i = 0; i < 30 * 500; i++) {
    if (i % 3000 === 1500) C.take()
    if (i % 3000 === 2700) C.release()
    if (C.mode === DRIVE && i % 40 === 0) {
      C.gas = 1
      C.steer = r.range(-0.7, 0.7)
    }
    const f = C.fade
    w.step()
    if (W.now !== last) {
      changes++
      if (!known.has(W.now) && f === 1 && C.fade === 1) missed++
      last = W.now
    }
    known = new Set(W.next.subarray(0, W.count))
    known.add(W.now)
  }
  console.log(`pieces: ${changes} changes, ${missed} not announced`)
  expect(changes).toBeGreaterThan(100)
  expect(missed).toBe(0)
}, 20000)
