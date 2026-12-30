import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { Rig, VIEWS, type View } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { wrap } from '../src/sim/geom.ts'
import { Show } from '../src/show/show.ts'
import { Growth, LAND, STAND } from '../src/show/growth.ts'
const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city)

/** Turn of the picture by itself, degrees in a second: while riding or at a stop, and in a flight from the cab to a stop or back. */ const QUIET = 60,
  FLYING = 105
/** Follows one camera and notes everything that must not happen. */
function follow(
  v: View | 'film' | 'intro',
  seconds: number,
  aspect = 16 / 9,
  seed = 3,
): { inside: string[]; turn: number; air: number; cuts: number[]; seen: number; under: number } {
  const w = new World(city, { seed, net }),
    show = new Show(w),
    r = new Rig(w, solid, show.growth)
  r.aspect = aspect
  if (v === 'film') r.setFilm(true)
  else if (v === 'intro') r.start('intro')
  else r.choose(v)
  const inside: string[] = [],
    cuts: number[] = []
  let flew = false,
    c0 = r.cuts,
    yaw = 0,
    last = 0,
    flat = 0,
    turn = 0,
    air = 0,
    seen = 0,
    n = 0,
    under = 9
  for (let i = 0; i < seconds * 60; i++) {
    if (i % 2 === 0) {
      w.step()
      show.step(1 / 30, r)
    }
    w.blend = i % 2 ? 0.999 : 0.5
    r.update(1 / 60)
    const cut = r.cuts !== c0
    if (cut) {
      cuts.push((i - last) / 60)
      last = i
      c0 = r.cuts
    }
    if (v === 'intro' && r.play !== 'intro') break
    if (r.flat) {
      flat = i
      continue
    }
    const s = solid.at(r.ex, r.ey, r.ez, 0.25)
    if (s && inside.length < 5) inside.push(`${s} at ${(i / 60).toFixed(1)} s`)
    under = Math.min(under, r.ez)
    const a = Math.atan2(r.ly - r.ey, r.lx - r.ex)
    if (!cut && i > flat + 3) {
      const d = Math.abs(wrap(a - yaw)) * 60 * 57.3
      if (r.flying || flew) air = Math.max(air, d)
      else turn = Math.max(turn, d)
    }
    flew = r.flying
    yaw = a
    n++
    if (
      Math.hypot(r.ex - w.cab.x, r.ey - w.cab.y) < 70 &&
      solid.clear(r.ex, r.ey, r.ez, w.cab.x, w.cab.y, w.traffic.Z[0] + 1.2)
    )
      seen++
  }
  return { inside, turn, air, cuts, seen: seen / Math.max(1, n), under }
}
for (const v of [...VIEWS, 'film'] as const)
  test(`camera "${v}" over the whole tour: never inside anything, no fast turns`, () => {
    const q = follow(v, 720)
    console.log(
      `${v}: fastest turn ${q.turn.toFixed(0)} deg/s, in flights ${q.air.toFixed(0)}, cab in sight ${(q.seen * 100).toFixed(0)} %, ${q.cuts.length} cuts, shortest shot ${q.cuts.length > 1 ? Math.min(...q.cuts.slice(1)).toFixed(1) : '-'} s`,
    )
    expect(q.inside).toEqual([])
    expect(q.turn).toBeLessThan(QUIET)
    expect(q.air).toBeLessThan(FLYING)
    if (v === 'bird') {
      expect(q.cuts.length).toBeLessThan(2)
      return
    }
    expect(q.under).toBeGreaterThan(0.3)
    expect(q.seen).toBeGreaterThan(0.85)
    if (v === 'street' || v === 'film') expect(Math.min(...q.cuts.slice(1))).toBeGreaterThanOrEqual(5)
  })
test('opening: glides, comes down and gets in without touching anything, wide and upright, whatever the traffic', () => {
  for (const [a, seed] of [
    [16 / 9, 1],
    [9 / 16, 1],
    [16 / 9, 5],
    [16 / 9, 9],
    [9 / 16, 12],
  ]) {
    const q = follow('intro', 21, a, seed)
    expect(q.inside).toEqual([])
    expect(q.turn).toBeLessThan(110) /* round the cab to its door; its own limits are in board.test.ts */
  }
})
test("bird's-eye: whatever the hand does, the picture never shows anything beyond the edge; a place under the pointer stays there", () => {
  const w = new World(city, { seed: 1, net }),
    r = new Rig(w, solid),
    S = Math.SQRT1_2
  r.choose('bird')
  let x0 = 1e9,
    x1 = -1e9
  for (const p of city.area) {
    const x = (p[0] + p[1]) * S
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
  }
  for (let i = 0; i < 4000; i++) {
    if (i % 90 < 30) {
      r.hold(true)
      r.drag(Math.sin(i) * 0.1 + (i % 700 < 350 ? 0.05 : -0.05), Math.cos(i * 1.3) * 0.1, 1 / 60)
    } else r.hold(false)
    if (i % 57 === 0) r.zoom(i % 2 ? 0.6 : 1.7, 0.3, -0.2)
    r.update(1 / 60)
    const x = (r.lx + r.ly) * S
    expect(x - (r.tall * r.aspect) / 2).toBeGreaterThan(x0 - 0.01)
    expect(x + (r.tall * r.aspect) / 2).toBeLessThan(x1 + 0.01)
  }
  r.whole()
  for (let i = 0; i < 200; i++) r.update(1 / 60)
  r.zoom(0.4, 0.1, 0.1)
  for (let i = 0; i < 200; i++) r.update(1 / 60)
  const a = r.ground(0.2, 0.1)
  r.zoom(0.6, 0.2, 0.1)
  for (let i = 0; i < 300; i++) r.update(1 / 60)
  const b = r.ground(0.2, 0.1)
  expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.2)
})
test('film: every shot of the reel is free and plays to the end, cab and events in place', () => {
  const w = new World(city, { seed: 1, net }),
    show = new Show(w),
    r = new Rig(w, solid, show.growth)
  r.start('reel')
  const shots = new Set<number>(),
    bad: string[] = []
  let catches = 0
  for (let i = 0; i < (r.reelLength + 2) * 30 && r.play === 'reel'; i++) {
    w.step()
    show.step(1 / 30, r)
    r.update(1 / 30)
    if (r.play !== 'reel') break
    shots.add(r.reelIndex)
    const s = solid.at(r.ex, r.ey, r.ez, 0.1)
    if (s && r.ez > 0.2 && !bad.includes(`${r.reel[r.reelIndex].id}: ${s}`)) bad.push(`${r.reel[r.reelIndex].id}: ${s}`)
    if (show.launches[0].running) catches++
  }
  console.log(`reel ${r.reelLength} s, touches: ${bad.join(', ') || 'nothing'}`)
  // the outline of a company is its whole plot, a shot may enter the open part of it; trees, houses and letters never
  const plots = new Set(city.buildings.filter(b => b.kind === 'company').map(b => b.id))
  expect(shots.size).toBe(r.reel.length)
  expect(catches).toBeGreaterThan(300)
  expect(bad.filter(b => !plots.has(b.split(': ')[1]))).toEqual([])
  expect(r.play).toBe('tour')
})
test('the way from the picture down to the cab has no step', () => {
  const w = new World(city, { seed: 1, net }),
    g = new Growth(city.buildings),
    r = new Rig(w, solid, g)
  w.cab.place(...city.start!.at, (city.start!.dir * Math.PI) / 180, 60)
  r.start('intro')
  r.clock = STAND + 0.02
  r.update(0)
  let x = 0,
    y = 0,
    z = 0,
    first = true,
    most = 0,
    was = 0
  for (let t = STAND + 0.02; t < LAND - 0.02; t += 1 / 120) {
    r.clock = t
    r.update(0)
    if (!first) {
      const v = Math.hypot(r.ex - x, r.ey - y, r.ez - z) * 120
      if (t > STAND + 2.5) most = Math.max(most, Math.abs(v - was) * 120)
      was = v
    }
    first = false
    x = r.ex
    y = r.ey
    z = r.ez
  }
  console.log(
    `last 2.5 s of the way down: strongest change of speed ${most.toFixed(0)} m/s2, arrives with ${was.toFixed(2)} m/s`,
  )
  expect(was).toBeLessThan(0.6)
})
