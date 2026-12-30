import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { Rig, type View } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { Show } from '../src/show/show.ts'
import { wrap } from '../src/sim/geom.ts'
import { mulberry } from './bench.ts'
/** Pulling out from the roadside is one soft curve, at uneven picture times too (also just after the opening). */
const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city)
const ids = (city.visits ?? []).filter(d => !d.to).flatMap(d => d.show.map(s => s.id))
interface Seen {
  t: number
  x: number
  y: number
  h: number
  look: number
  roll: number
  off: number
  lane: number
}
/** from the last moment in which it stands until so many seconds later; before() says when to begin looking */
function drive(view: View, seconds: number, seed: number, id = ''): Seen[] {
  const w = new World(city, { seed, net }),
    s = new Show(w),
    r = new Rig(w, solid, s.growth),
    rnd = mulberry(seed),
    C = w.cab,
    T = w.traffic
  r.aspect = 1.63
  r.launch = (a, b) => s.forVisit(a, b)
  C.park(1)
  r.start('tour')
  r.choose(view)
  let log: Seen[] = [],
    gone = 0,
    t = 0,
    left = false,
    stood = !id
  const step = (dt: number): void => {
    const n = w.advance(dt)
    for (let i = 0; i < n; i++) s.step(1 / 30, r)
    r.update(dt)
    t += dt
  }
  if (id) {
    for (let i = 0; i < 180; i++) step(1 / 60)
    r.there(id)
    for (let i = 0; i < 150; i++) step(1 / 60)
  }
  for (let i = 0; i < 9000 && gone < seconds; i++) {
    const dt = 0.008 + 0.022 * rnd()
    step(dt)
    if (id && !left && t > 7) {
      left = true
      r.leave()
    }
    if (id && !left) continue
    stood ||= C.speed < 0.01
    if (!stood) continue
    /* new round: xAI and Tesla are one visit, and the cab may still be rolling to its place when it is left; what counts here is pulling out */ if (
      r.flying ||
      r.showing !== view
    ) {
      log = []
      gone = 0
      if (C.speed > 0.01)
        return [] /* already on its way before the camera is back: the flight is looked at elsewhere */
      continue
    }
    const k = w.blend,
      P = (a: Float64Array, b: Float64Array): number => a[0] + (b[0] - a[0]) * k
    if (gone || C.speed > 0.01) {
      gone += dt
      log.push({
        t,
        x: P(T.PX, T.X),
        y: P(T.PY, T.Y),
        h: P(T.PH, T.H),
        look: Math.atan2(r.ly - r.ey, r.lx - r.ex),
        roll: C.roll,
        off: T.cabSide,
        lane: T.path[1],
      })
    }
  }
  return log
}
/** the greatest acceleration of a value, taken over stretches of about 1/15 s */
const push = (l: Seen[], f: (a: Seen, b: Seen) => number): number => {
  let most = 0,
    was = NaN,
    old = 0,
    i = 0
  for (let j = 1; j < l.length; j++) {
    const d = l[j].t - l[i].t
    if (d < 1 / 15) continue
    const v = f(l[i], l[j]) / d
    if (!isNaN(was)) most = Math.max(most, Math.abs(v - was) / ((d + old) / 2))
    was = v
    old = d
    i = j
  }
  return most
}
/** single pictures: how much the speed of a value changes from one to the next beyond that */
const jump = (l: Seen[], f: (a: Seen, b: Seen) => number): number => {
  let most = 0
  for (let j = 2; j < l.length; j++)
    most = Math.max(
      most,
      Math.abs(f(l[j - 1], l[j]) / (l[j].t - l[j - 1].t) - f(l[j - 2], l[j - 1]) / (l[j - 1].t - l[j - 2].t)),
    )
  return most
}
const turn = (a: Seen, b: Seen): number => wrap(b.h - a.h),
  look = (a: Seen, b: Seen): number => wrap(b.look - a.look),
  way = (a: Seen, b: Seen): number => Math.hypot(b.x - a.x, b.y - a.y),
  lean = (a: Seen, b: Seen): number => b.roll - a.roll
/** the nose points where the cab goes */
const skew = (l: Seen[]): number => {
  let most = 0
  for (let i = 0, j = 1; j < l.length; j++) {
    if (way(l[i], l[j]) < 0.25) continue
    most = Math.max(most, Math.abs(wrap(Math.atan2(l[j].y - l[i].y, l[j].x - l[i].x) - l[i].h - turn(l[i], l[j]) / 2)))
    i = j
  }
  return most
}
const say = (l: Seen[]): string =>
  `turning ${push(l, turn).toFixed(2)} rad/s2 (one picture ${jump(l, turn).toFixed(3)} rad/s), view ${push(l, look).toFixed(2)} (${jump(l, look).toFixed(3)}), speed ${push(l, way).toFixed(2)} m/s2 (${jump(l, way).toFixed(3)} m/s), lean ${push(l, lean).toFixed(2)}, nose off its way ${skew(l).toFixed(3)} rad`
test('out of the bay after the opening: one soft curve into the lane', () => {
  for (const view of ['seat', 'behind'] as View[])
    for (const seed of [1, 2]) {
      const l = drive(view, 7, seed)
      console.log(`${view}: ${say(l)}`)
      for (let i = 1; i < l.length; i++) expect(l[i].off).toBeLessThanOrEqual(l[i - 1].off + 1e-9)
      expect(l[0].off).toBeGreaterThan(4)
      const at = (q: number): number => l.find(v => v.off < 4.2 * q)!.t
      console.log(`from 98 % to 2 % of the way aside in ${(at(0.02) - at(0.98)).toFixed(1)} s`)
      expect(push(l, turn)).toBeLessThan(1)
      expect(jump(l, turn)).toBeLessThan(0.06)
      expect(push(l, way)).toBeLessThan(3.2)
      expect(skew(l)).toBeLessThan(0.03)
      expect(push(l, look)).toBeLessThan(view === 'seat' ? 0.8 : 1.2)
    }
})
test('away from every stop, also after "Be there now": the same', () => {
  let n = 0
  const worst = { turn: 0, way: 0, skew: 0, look: 0, jump: 0, at: '', back: '' }
  for (const id of ids) {
    const l = drive('seat', 6, 1, id)
    if (l.length < 60) continue
    n++
    const v = push(l, turn)
    if (v > worst.turn) {
      worst.turn = v
      worst.at = id
    }
    worst.way = Math.max(worst.way, push(l, way))
    worst.skew = Math.max(worst.skew, skew(l))
    worst.look = Math.max(worst.look, push(l, look))
    worst.jump = Math.max(worst.jump, jump(l, turn))
    for (let i = 1; i < l.length && l[i].t - l[0].t < 4; i++) if (l[i].off > l[i - 1].off + 0.002) worst.back = id
  }
  console.log(`${n} stops: ${JSON.stringify(worst)}`)
  expect(n).toBeGreaterThan(4)
  expect(worst.back).toBe('')
  expect(worst.turn).toBeLessThan(1.6)
  expect(worst.jump).toBeLessThan(0.07)
  expect(worst.way).toBeLessThan(3.4)
  expect(worst.skew).toBeLessThan(0.06)
  expect(worst.look).toBeLessThan(0.8)
}, 60000)
