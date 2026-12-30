import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { Rig, type View } from '../src/cam/rig.ts'
import { ray } from '../src/cam/pick.ts'
import { SEAT, seatLook, share } from '../src/cam/seat.ts'
import { Solid } from '../src/cam/solid.ts'
import { wrap } from '../src/sim/geom.ts'
import { Rng } from '../src/sim/rng.ts'
import { DRIVE } from '../src/sim/cab.ts'
import { Show } from '../src/show/show.ts'
const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city)

/** A place in the picture of r: x, y from the middle in shares of the picture height. */
function project(r: Rig, x: number, y: number, z: number): [number, number, number] {
  let fx = r.lx - r.ex,
    fy = r.ly - r.ey,
    fz = r.lz - r.ez
  const n = Math.hypot(fx, fy, fz)
  fx /= n
  fy /= n
  fz /= n
  const h = Math.hypot(fx, fy),
    dx = x - r.ex,
    dy = y - r.ey,
    dz = z - r.ez,
    a = (dx * fy - dy * fx) / h,
    b = (-fz * fx * dx - fz * fy * dy) / h + h * dz,
    d = dx * fx + dy * fy + dz * fz,
    k = r.flat ? r.tall : 2 * Math.tan(r.fov / 2) * d
  return [a / k, b / k, d]
}
/** Watches the picture from one frame to the next: how far do things at the point looked at move, in picture heights per second; how fast does the look turn. */
class Eye {
  pts = new Float64Array(15)
  ok = false
  most = 0
  turn = 0
  hard: string[] = []
  inside: string[] = []
  where = ''
  private o = new Float64Array(6)
  private cuts = 0
  private snap = false
  private yaw = 0
  private r: Rig
  blurs = 0
  constructor(r: Rig) {
    this.r = r
    this.cuts = r.cuts
  }
  step(dt: number, name: string): void {
    const r = this.r,
      yaw = Math.atan2(r.ly - r.ey, r.lx - r.ex),
      cut = r.cuts !== this.cuts
    let m = 0
    if (this.ok && !this.snap) {
      for (let i = 0; i < 5; i++) {
        const q = project(r, this.pts[i * 3], this.pts[i * 3 + 1], this.pts[i * 3 + 2]),
          a = (i & 1 ? 0.25 : -0.25) * (i === 4 ? 0 : 1),
          b = (i & 2 ? 0.25 : -0.25) * (i === 4 ? 0 : 1)
        m = Math.max(m, q[2] <= 0 ? 9 : Math.hypot(q[0] - a, q[1] - b))
      }
      m /= dt
      const t = Math.abs(wrap(yaw - this.yaw)) / dt
      if (cut || m > 12) this.hard.push(`${name}: ${cut ? 'cut' : ''} ${m.toFixed(1)}`)
      else {
        if (m > this.most) {
          this.most = m
          this.where = name
        }
        this.turn = Math.max(this.turn, t)
      }
    }
    if (this.snap) this.blurs++
    if (!r.flat) {
      const s = solid.at(r.ex, r.ey, r.ez, 0.1)
      if (s) this.inside.push(`${name}: ${s}`)
    }
    this.cuts = r.cuts
    this.snap = r.snap
    this.yaw = yaw
    const d = r.flat ? 300 : Math.max(8, Math.hypot(r.lx - r.ex, r.ly - r.ey, r.lz - r.ez))
    for (let i = 0; i < 5; i++) {
      ray(r, (i & 1 ? 0.25 : -0.25) * (i === 4 ? 0 : 1), (i & 2 ? 0.25 : -0.25) * (i === 4 ? 0 : 1), this.o)
      this.pts[i * 3] = this.o[0] + this.o[3] * d
      this.pts[i * 3 + 1] = this.o[1] + this.o[4] * d
      this.pts[i * 3 + 2] = this.o[2] + this.o[5] * d
    }
    this.ok = true
  }
}
const ALL = ['seat', 'behind', 'wheel', 'drone', 'bird', 'street', 'whole'] as const,
  go = (r: Rig, v: string): void => {
    if (v === 'whole') r.whole()
    else r.choose(v as View)
  }
const sit = (seed: number, aspect = 16 / 9): { w: World; r: Rig; e: Eye; run: (s: number, name: string) => void } => {
  const w = new World(city, { seed, net }),
    r = new Rig(w, solid)
  r.aspect = aspect
  r.choose('behind')
  let k = 0
  const e = new Eye(r)
  return {
    w,
    r,
    e,
    run: (s, name) => {
      for (let i = 0; i < s * 60; i++) {
        if (k++ % 2 === 0) w.step()
        w.blend = k % 2 ? 0.5 : 0.999
        r.update(1 / 60)
        e.step(1 / 60, name)
      }
    },
  }
}

test('every change of view, at many places of the city: no jump, no cut without a soft fade, never through a house', () => {
  const by = new Map<string, number>()
  let blurs = 0,
    worst = 0,
    turn = 0,
    longest = 0
  for (const [seed, aspect] of [
    [1, 16 / 9],
    [2, 9 / 16],
    [3, 16 / 9],
  ] as const) {
    const { r, e, run } = sit(seed, aspect),
      n = new Rng(seed * 31)
    run(2, 'start')
    for (let round = 0; round < 3; round++)
      for (const a of ALL)
        for (const b of ALL) {
          if (a === b) continue
          go(r, a)
          run(3, `to ${a}`)
          e.most = 0
          go(r, b)
          let t = 0
          run(1 / 60, `${a}-${b}`)
          while ((r.flying || r.ghost > 0) && t < 4) {
            run(1 / 60, `${a}-${b} at ${r.cab()}`)
            t += 1 / 60
          }
          longest = Math.max(longest, t)
          by.set(`${a}-${b}`, Math.max(by.get(`${a}-${b}`) ?? 0, e.most))
          worst = Math.max(worst, e.most)
          run(n.range(0.2, 3), `after ${a}-${b}`)
        }
    expect(e.hard.slice(0, 6)).toEqual([])
    expect(e.inside.slice(0, 6)).toEqual([])
    blurs += e.blurs
    turn = Math.max(turn, e.turn)
  }
  console.log(
    `views: fastest change of the picture ${worst.toFixed(1)} heights/s, fastest turn ${(turn * 57.3).toFixed(0)} deg/s, longest change ${longest.toFixed(2)} s, ${blurs} fades\n  ${[
      ...by,
    ]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, v]) => `${k} ${v.toFixed(1)}`)
      .join(', ')}`,
  )
  expect(worst).toBeLessThan(5)
  expect(turn * 57.3).toBeLessThan(200)
  expect(longest).toBeLessThan(3)
}, 60000)
test('a second key during the flight changes the goal without a jump; also while steering and when the cab is put somewhere else', () => {
  const { w, r, e, run } = sit(5),
    n = new Rng(9)
  run(2, 'start')
  let last = 'start'
  for (let i = 0; i < 260; i++) {
    const v = ALL[n.int(ALL.length)]
    go(r, v)
    last = `${last.split(' ')[0]} > ${v} ${i}`
    run(n.range(0.05, 1.6), last)
    last = v
    if (i % 13 === 5) {
      w.cab.take()
      run(0.5, 'takes the wheel')
      w.cab.gas = 1
      w.cab.steer = n.range(-0.6, 0.6)
    }
    if (i % 13 === 11 && w.cab.mode === DRIVE) {
      w.cab.release()
      run(0.5, 'gives it back')
    }
    if (i % 17 === 3) {
      w.cab.jump(n.int(net.stops.length))
      run(1, 'jump')
    }
  }
  console.log(
    `restless visitor: fastest change ${e.most.toFixed(1)} heights/s (${e.where}), turn ${(e.turn * 57.3).toFixed(0)} deg/s, ${e.blurs} fades`,
  )
  expect(e.hard.slice(0, 8)).toEqual([])
  expect(e.inside).toEqual([])
}, 40000)
test('reduced motion: every change is a fade, nothing flies', () => {
  const { r, e, run } = sit(4)
  r.calm = true
  run(1, 'start')
  for (const a of ALL)
    for (const b of ALL)
      if (a !== b) {
        go(r, a)
        run(1, a)
        go(r, b)
        run(0.1, b)
        expect(r.flying).toBe(false)
        run(0.6, b)
      }
  expect(e.hard).toEqual([])
}, 20000)
test('from the seat the whole screen is in the picture, in the middle at the bottom, clear of the buttons, in every shape of window', () => {
  for (const [W, H, foot] of [
    [1024, 768, 0],
    [1280, 720, 0],
    [1680, 720, 0],
    [390, 844, 66 / 844],
    [640, 380, 0],
    [768, 1024, 66 / 1024],
  ] as const) {
    const w = new World(city, { seed: 1, net }),
      r = new Rig(w, solid)
    r.aspect = W / H
    r.foot = foot
    r.choose('seat')
    w.step()
    w.blend = 1
    r.update(1 / 60)
    const c = Math.cos(w.cab.h),
      s = Math.sin(w.cab.h),
      xs: number[] = [],
      ys: number[] = []
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = SEAT.sx + b * SEAT.tall * Math.sin(SEAT.lean),
        y = a * SEAT.half,
        z = SEAT.sz + b * SEAT.tall * Math.cos(SEAT.lean),
        q = project(r, w.cab.x + c * x - s * y, w.cab.y + s * x + c * y, w.traffic.Z[0] + z)
      xs.push((q[0] * H) / W)
      ys.push(q[1])
    }
    const wide = Math.max(...xs) - Math.min(...xs),
      low = Math.min(...ys),
      top = Math.max(...ys),
      L = seatLook(W / H, foot)
    console.log(
      `${W}x${H}: screen ${(wide * 100).toFixed(0)} % of the width, from ${((low + 0.5) * 100).toFixed(0)} to ${((top + 0.5) * 100).toFixed(0)} % of the height, lens ${(L.fov * 57.3).toFixed(0)} deg, looks ${(L.pitch * 57.3).toFixed(0)} deg up, horizon at ${(50 - (50 * Math.tan(L.pitch)) / Math.tan(L.fov / 2)).toFixed(0)} %`,
    )
    expect(Math.max(...xs)).toBeLessThan(0.47)
    expect(low + 0.5).toBeGreaterThan(foot + 0.02)
    expect(top + 0.5).toBeLessThan(0.5)
    expect(Math.abs(Math.max(...xs) + Math.min(...xs))).toBeLessThan(0.02)
    expect(wide).toBeLessThanOrEqual(share(W / H) * 1.1)
  }
})
test('leaving the seat at a stop: the camera is never seen inside the car on its way out, a whole round long, and leaves without a jerk', () => {
  const w = new World(readMap('city'), { seed: 1 }),
    s = new Show(w),
    r = new Rig(w, undefined, s.growth),
    T = w.traffic
  r.aspect = 1.6
  r.launch = q => s.forVisit(q)
  r.choose('seat')
  let inside = 0,
    flights = 0,
    was = false,
    most = 0
  const p = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  let same = 0,
    cuts = 0
  for (let i = 0; i < 30 * 460; i++) {
    w.step()
    s.step(1 / 30, r)
    r.update(1 / 30)
    const c = Math.cos(T.H[0]),
      q = Math.sin(T.H[0]),
      dx = r.ex - T.X[0],
      dy = r.ey - T.Y[0],
      a = dx * c + dy * q,
      b = -dx * q + dy * c,
      z = r.ez - T.Z[0]
    if (r.showing !== 'seat' && Math.abs(a) < 2.6 && Math.abs(b) < 1.2 && z < 1.9) inside++
    same = r.cuts === cuts ? same + 1 : 0
    cuts = r.cuts
    if (r.flat || !r.visit) same = 0 /* the picture from above has its eye far away on purpose */
    p.push([r.ex, r.ey, r.ez])
    p.shift()
    if (r.flying && !was) flights++
    was = r.flying
    if (same >= 4 && same < 14)
      most = Math.max(most, Math.hypot(...[0, 1, 2].map(k => p[2][k] - 2 * p[1][k] + p[0][k])))
  }
  console.log(
    `${flights} flights, eye inside the car ${inside} pictures, strongest change of its step just after a soft change, once it shows through ${(most * 100).toFixed(1)} cm`,
  )
  expect(flights).toBeGreaterThan(20)
  expect(inside).toBe(0)
  expect(most).toBeLessThan(0.25)
}, 60000)
test('out of the cab through the window and in again: one move without a cut, beside the cab only where there is room, and whoever is outside stays outside', () => {
  const w = new World(city, { seed: 7, net }),
    r = new Rig(w, solid),
    dt = 1 / 60,
    sec = (s: number, f: () => void = () => {}): void => {
      for (let i = 0; i < s * 60; i++) {
        w.advance(dt)
        r.update(dt)
        f()
      }
    }
  r.start('tour')
  r.choose('seat')
  sec(4)
  let out = 0,
    faded = 0,
    most = 0,
    spin = 0,
    long = 0,
    near = 9,
    hit = ''
  const seat = (): [number, number, number] => {
    const o = r.aboard(0, 0, 0),
      h = Math.atan2(r.aboard(1, 0, 0)[1] - o[1], r.aboard(1, 0, 0)[0] - o[0]),
      c = Math.cos(h),
      s = Math.sin(h),
      x = r.ex - o[0],
      y = r.ey - o[1]
    return [x * c + y * s, y * c - x * s, r.ez - o[2]]
  }
  for (let k = 0; k < 40; k++) {
    while (r.visit || r.flying || r.showing !== 'seat') sec(1 / 60)
    sec(1 + (k % 7))
    if (r.visit || r.flying || r.showing !== 'seat') continue
    for (const v of ['behind', 'seat'] as View[]) {
      const cuts = r.cuts
      r.choose(v)
      let t = 0,
        a = seat(),
        yaw = Math.atan2(r.ly - r.ey, r.lx - r.ex)
      sec(0.01)
      if (!r.stepping) {
        faded++
        sec(1)
        continue
      }
      if (v === 'behind') out++
      while (r.stepping && t < 4) {
        w.advance(dt)
        r.update(dt)
        t += dt
        if (r.visit || r.cuts !== cuts) break
        const b = seat(),
          h = Math.atan2(r.ly - r.ey, r.lx - r.ex)
        most = Math.max(most, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / dt)
        spin = Math.max(spin, Math.abs(wrap(h - yaw)) / dt)
        /* never through the roof, the pillar behind the door or a headrest: inside only in the band of the window */ if (
          Math.abs(b[1]) > 0.55 &&
          Math.abs(b[1]) < 1 &&
          b[0] > -2.2
        )
          near = Math.min(near, 0.45 - Math.abs(b[0] - 0.1), 1.22 - b[2], b[2] - 0.98)
        const s = solid.at(r.ex, r.ey, r.ez, 0.1)
        if (s) hit = s
        a = b
        yaw = h
      }
      if (t < 4) long = Math.max(long, t)
      sec(0.5)
    }
    r.choose('seat')
    sec(1)
  }
  console.log(
    `${out} times out, ${faded} soft changes instead; longest ${long.toFixed(2)} s, at most ${most.toFixed(1)} m/s beside the cab, turns ${spin.toFixed(2)} rad/s, room in the window ${near.toFixed(2)} m`,
  )
  expect(out).toBeGreaterThan(15)
  expect(long).toBeLessThan(2.5)
  expect(most).toBeLessThan(14)
  expect(spin).toBeLessThan(2.6)
  expect(near).toBeGreaterThan(0)
  expect(hit).toBe('')
  // outside for good: after every stop the camera is behind the cab again
  r.choose('behind')
  let stops = 0,
    was = false,
    back = 0
  for (let i = 0; i < 200 * 60; i++) {
    w.advance(dt)
    r.update(dt)
    if (was && !r.visit) stops++
    was = r.visit !== null
    if (r.showing === 'seat') back++
  }
  expect(stops).toBeGreaterThan(3)
  expect(back).toBe(0)
  expect(r.view).toBe('behind')
})
