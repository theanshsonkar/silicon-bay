// After the dive behind the cab, round to its front, through the open door onto the seat: one uncut soft move that never stands still
import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { Show } from '../src/show/show.ts'
import { LAND, LEAVE, STAND } from '../src/show/growth.ts'
import { AWAY } from '../src/cam/board.ts'
import { wrap } from '../src/sim/geom.ts'
import { readdirSync } from 'node:fs'
import { open } from '../tools/baked.ts'
import { mulberry } from './bench.ts'
/** people and trees that belong to the picture of the city itself: x, y, height above the ground from which on it is wide, half its width */
const dir = new URL('../city/blocks/', import.meta.url),
  still: number[][] = []
for (const f of readdirSync(dir).filter(f => f.endsWith('.far') && f !== 'wide.far')) {
  const F = open(new URL(f, dir)),
    P = new Float32Array(F.get('places').buffer)
  for (let i = 0; i < F.head.places; i++)
    if (/^person/.test(F.head.protos[P[i * 12 + 11]])) still.push([P[i * 12], P[i * 12 + 1]])
}
const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city)
interface Seen {
  t: number
  f: number
  l: number
  z: number
  yaw: number
  pitch: number
  fov: number
  door: number
  v: number
  ex: number
  ey: number
  /** nearest somebody to the eye, and to the line from the eye to the cab */ near: number
  before: number
}
function folk(w: World, r: Rig): { near: number; before: number } {
  const P = w.people,
    C = w.cab
  let near = 99,
    before = 99
  const line = (x: number, y: number, wide: number): void => {
    const dx = C.x - r.ex,
      dy = C.y - r.ey,
      n = dx * dx + dy * dy,
      q = Math.hypot(x - r.ex, y - r.ey)
    near = Math.min(near, q - wide)
    const u = ((x - r.ex) * dx + (y - r.ey) * dy) / n
    if (u > 0 && u < 1 - 2.2 / Math.sqrt(n))
      before = Math.min(before, Math.abs((x - r.ex) * dy - (y - r.ey) * dx) / Math.sqrt(n) - wide)
  }
  if (r.ez < 3) {
    for (let i = 0; i < P.count; i++) if (P.seen[i] && !P.gone[i]) line(P.X[i], P.Y[i], 0.3)
    for (const p of still) line(p[0], p[1], 0.3)
    const T = w.traffic
    for (let i = 1; i < T.n; i++) if (T.seen[i]) line(T.X[i], T.Y[i], 1)
  }
  return { near, before }
}
export function film(aspect: number, seed: number, even = true): Seen[] {
  const w = new World(city, { seed, net }),
    s = new Show(w),
    r = new Rig(w, solid, s.growth),
    rnd = mulberry(seed),
    log: Seen[] = []
  r.aspect = aspect
  r.start('intro')
  r.clock = STAND - 1
  for (let t = STAND - 1; t < 24;) {
    const dt = even ? 1 / 60 : 0.008 + 0.022 * rnd(),
      n = w.advance(dt)
    for (let i = 0; i < n; i++) s.step(1 / 30, r)
    r.update(dt)
    t = r.play === 'intro' ? r.clock : t + dt
    if (r.flat) continue
    const C = w.cab,
      c = Math.cos(C.h),
      q = Math.sin(C.h),
      dx = r.ex - C.x,
      dy = r.ey - C.y
    log.push({
      t,
      f: dx * c + dy * q,
      l: dy * c - dx * q,
      z: r.ez,
      yaw: Math.atan2(r.ly - r.ey, r.lx - r.ex) - C.h,
      pitch: Math.atan2(r.lz - r.ez, Math.hypot(r.lx - r.ex, r.ly - r.ey)),
      fov: Math.log(r.fov),
      door: C.door,
      v: C.speed,
      ex: r.ex,
      ey: r.ey,
      ...folk(w, r),
    })
  }
  return log
}
for (const aspect of [1.63, 0.46])
  test(`one soft curve onto the seat, picture ${aspect}`, () => {
    const l = film(aspect, 1),
      at = (t: number): Seen => l.find(v => v.t >= t)!,
      d = 1 / 60,
      way = (a: Seen, b: Seen): number => Math.hypot(b.f - a.f, b.l - a.l, b.z - a.z) / d
    // from its arrival behind the cab until it sits down it always moves
    let slow = 9,
      spin = 0,
      push = 0,
      turn = 0,
      lens = 0,
      tilt = 0
    const from = l.findIndex(v => v.t > 13.6),
      to = l.findIndex(v => v.t > LAND + 0.5),
      wide = 1 + l.findIndex(v => v.t > LEAVE) /* until then it is still the flat picture from above, only nearer */
    for (let i = from; i < to; i++) {
      const [a, b, c] = [l[i - 1], l[i], l[i + 1]]
      if (b.t < 19) slow = Math.min(slow, way(a, b))
      push = Math.max(push, Math.hypot(c.f - 2 * b.f + a.f, c.l - 2 * b.l + a.l, c.z - 2 * b.z + a.z) / d / d)
    }
    let jerk = 0,
      was = [0, 0, 0]
    for (let i = wide; i < to; i++) {
      const [a, b, c] = [l[i - 1], l[i], l[i + 1]]
      spin = Math.max(spin, Math.abs(wrap(c.yaw - b.yaw)) / d)
      const now = [
        wrap(wrap(c.yaw - b.yaw) - wrap(b.yaw - a.yaw)) / d / d,
        (c.pitch - 2 * b.pitch + a.pitch) / d / d,
        (c.fov - 2 * b.fov + a.fov) / d / d,
      ]
      turn = Math.max(turn, Math.abs(now[0]))
      tilt = Math.max(tilt, Math.abs(now[1]))
      lens = Math.max(lens, Math.abs(now[2]))
      if (i > wide)
        jerk = Math.max(jerk, Math.abs(now[0] - was[0]), Math.abs(now[1] - was[1]), Math.abs(now[2] - was[2]))
      was = now
    }
    console.log(
      `${aspect}: slowest ${slow.toFixed(2)} m/s, push ${push.toFixed(1)} m/s2, turns ${spin.toFixed(2)} rad/s, ${turn.toFixed(1)} rad/s2, tilt ${tilt.toFixed(1)}, lens ${lens.toFixed(1)}, change of push from picture to picture ${jerk.toFixed(2)}`,
    )
    expect(slow).toBeGreaterThan(1.2)
    expect(push).toBeLessThan(16)
    expect(spin).toBeLessThan(1.9)
    expect(turn).toBeLessThan(4.5)
    expect(tilt).toBeLessThan(3)
    expect(lens).toBeLessThan(6)
    expect(jerk).toBeLessThan(0.6) // no corner: the push itself has no step
    // behind it, low, then to its right, then before its front corner
    const a = at(13.6)
    expect(a.f + 2.12).toBeLessThan(-4.6)
    expect(a.f + 2.12).toBeGreaterThan(-6.2)
    expect(a.z).toBeLessThan(1.3)
    expect(at(15.5).l).toBeLessThan(-3.9)
    expect(at(16.7).f).toBeGreaterThan(3)
    // never through the cab or its open door
    for (const v of l) {
      if (v.t < 13 || v.t > LAND) continue
      const body = Math.abs(v.f) < 2.3 && Math.abs(v.l) < 1.15
      if (body) {
        expect(v.f).toBeGreaterThan(-0.6)
        expect(v.f).toBeLessThan(0.25)
        if (v.l < -0.7) expect(v.door).toBeGreaterThan(0.97)
      }
      if (v.door > 0.05 && v.l > -2.45 && v.l < -0.95) expect(v.f).toBeLessThan(0.2)
    }
    const go = l.find(v => v.t > 15 && v.v > 0.02)!
    console.log(`pulls out at ${go.t.toFixed(2)}, ${(go.t - 13.6).toFixed(1)} s after it came behind the cab`)
    expect(go.t).toBeLessThan(AWAY + 0.4)
    const end = l.filter(v => v.t > LAND && v.v < 0.02)
    for (const v of end) {
      expect(Math.abs(v.l)).toBeLessThan(0.01)
      expect(Math.abs(wrap(v.yaw))).toBeLessThan(0.01)
    }
  })
test('nothing stands or walks in the way', () => {
  for (const aspect of [1.63, 0.46])
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const l = film(aspect, seed)
      let near = 99,
        before = 99,
        who = ''
      for (const v of l)
        if (v.t < LAND && v.t > 11) {
          const hit = solid.at(v.ex, v.ey, v.z, 0.3)
          if (hit) who = `${hit} at ${v.t.toFixed(1)}`
          if (v.t < 18.8) {
            if (v.near < near) near = v.near
            if (v.before < before) before = v.before
          }
        }
      console.log(
        `${aspect} ${seed}: nearest to the eye ${near.toFixed(1)} m, to the line of sight ${before.toFixed(1)} m`,
      )
      expect(who).toBe('')
      expect(near).toBeGreaterThan(1.5)
      expect(before).toBeGreaterThan(0.8)
    }
})
test('reduced motion: two soft changes and no way round', () => {
  const w = new World(city, { seed: 1, net }),
    s = new Show(w),
    r = new Rig(w, solid, s.growth)
  r.aspect = 1.63
  r.calm = true
  r.start('intro')
  let still = 0,
    moved = 0,
    t = 0,
    was = [0, 0],
    open = 0
  for (; r.play === 'intro' && t < 30; t += 1 / 60) {
    const n = w.advance(1 / 60)
    for (let i = 0; i < n; i++) s.step(1 / 30, r)
    r.update(1 / 60)
    if (r.play === 'intro' && !r.flat && r.clock > 15.75) {
      const d = still ? Math.hypot(r.ex - was[0], r.ey - was[1]) : 0
      moved = Math.max(moved, d)
      was = [r.ex, r.ey]
      still += 1 / 60
      open = Math.max(open, w.cab.door)
    }
  }
  console.log(`seat after ${t.toFixed(1)} s, the cab from outside for ${still.toFixed(1)} s, door ${open.toFixed(2)}`)
  expect(t).toBeLessThan(15)
  expect(still).toBeGreaterThan(1.8)
  expect(moved).toBeLessThan(0.001)
  expect(open).toBe(1)
  expect(r.view).toBe('seat')
  let go = 0
  while (w.cab.speed < 0.02 && go < 6) {
    const n = w.advance(1 / 60)
    for (let i = 0; i < n; i++) s.step(1 / 30, r)
    r.update(1 / 60)
    go += 1 / 60
  }
  expect(go).toBeLessThan(3)
})
