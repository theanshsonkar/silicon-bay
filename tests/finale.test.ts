import { expect, test } from 'vitest'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { DOCK, LAND, STAND, TITLE_TO } from '../src/show/growth.ts'
import { QUICK_END } from '../src/show/launch.ts'
import { Show } from '../src/show/show.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { readMap } from '../tools/city-files.ts'

const map = readMap('city'),
  net = new Net(map),
  solid = new Solid(map)
const open = (calm = false) => {
  const w = new World(map, { seed: 1, net }),
    s = new Show(w),
    r = new Rig(w, solid, s.growth)
  r.calm = calm
  r.aspect = 16 / 9
  r.start('intro')
  const l = s.launches[0],
    go = (): void => {
      const t = w.now
      w.advance(1 / 60)
      s.step(w.now - t, r)
      r.update(1 / 60)
      s.picture(r)
    }
  return { w, s, r, l, go }
}
test('end of the opening: the rocket goes up on the hit, comes back, is caught, and stands ready with its ship before the cab moves', () => {
  const { r, l, go } = open(),
    rest = l.pose.booster[2]
  let z = rest,
    up = 0,
    caught = -1,
    jump = 0,
    seen = 1,
    i = 0
  for (; i < (LAND + 3) * 60; i++) {
    const before = r.clock
    go()
    const c = i / 60,
      p = l.pose,
      v = Math.abs(p.booster[2] - z)
    if (c < TITLE_TO - 3.05) expect(l.running).toBe(false)
    /* 3, 2, 1 before every launch, in the opening up to the hit; before, the event began on the hit */ if (
      c <
      TITLE_TO - 0.05
    )
      expect(p.booster[2]).toBe(rest)
    if (p.boosterSeen > 0.9 && seen > 0.9) jump = Math.max(jump, v)
    z = p.booster[2]
    seen = p.boosterSeen
    if (p.boosterSeen > 0.9) up = Math.max(up, z)
    if (caught < 0 && c > STAND + 2 && l.t > 16.1) caught = before
    expect(l.launches).toBe(0)
  }
  expect(up).toBeGreaterThan(150)
  expect(jump).toBeLessThan(5)
  expect(caught).toBeGreaterThan(DOCK - 0.4)
  expect(caught).toBeLessThan(DOCK)
  /* the camera goes round the cab after that, so the rocket is caught before the seat, no longer with it */ expect(
    l.running,
  ).toBe(false)
  expect(l.pose.booster[2]).toBe(rest)
  expect(l.pose.shipSeen).toBe(1)
  expect(l.pose.bridge).toBe(0)
  expect(QUICK_END).toBeLessThan(LAND + 2.4)
})
test('left early, at any moment: it stands ready at once, and the long launch of the first stop can begin from its start; reduced motion: it stays where it is', () => {
  for (const at of [3, 8.2, 9.5, 11, 14.5, 16.1]) {
    const { s, r, l, go } = open()
    for (let i = 0; i < at * 60; i++) go()
    r.skip()
    go()
    expect(l.running).toBe(false)
    expect(l.pose.shipSeen).toBe(1)
    expect(l.pose.open).toBe(0)
    expect(s.forVisit(true)).toBe(0)
    go()
    go()
    expect(l.t).toBeGreaterThan(0)
    expect(l.t).toBeLessThan(0.1)
    expect(l.launches).toBe(1)
  }
  const { l, go } = open(true)
  for (let i = 0; i < 12 * 60; i++) {
    go()
    expect(l.running).toBe(false)
  }
})

test('three rounds: before the stop at the pad it stands ready, and the long launch begins there with its count; seen from above it flies on and on; out of the picture nothing starts', () => {
  const w = new World(map, { seed: 2, net }),
    s = new Show(w),
    r = new Rig(w, solid, s.growth),
    l = s.launches[0]
  r.aspect = 16 / 9
  r.launch = go => s.forVisit(go)
  r.choose('seat')
  let stops = 0,
    late = 0,
    was = 0,
    unseen = 0,
    visit = false
  const go = (): void => {
    const t = w.now
    w.advance(1 / 30)
    s.step(w.now - t, r)
    r.update(1 / 30)
  }
  for (let i = 0; i < 22 * 60 * 30; i++) {
    const before = l.busy
    go()
    const v = !!r.visit?.def.launch
    if (l.launches !== was) {
      if (!l.short) {
        stops++
        if (before) late++
      } else if (!r.has(l.x, l.y, 45)) unseen++
      was = l.launches
    }
    visit = v
  }
  void visit
  const n = was
  r.whole()
  for (let i = 0; i < 120 * 30; i++) go()
  console.log(
    `three rounds: ${stops} long launches, ${late} of them while something was still going on, ${n - stops} by the way, ${l.launches - n} in two minutes from above`,
  )
  expect(stops).toBeGreaterThanOrEqual(3)
  expect(late).toBe(0)
  expect(unseen).toBeLessThanOrEqual(1)
  expect(l.launches - n).toBeGreaterThan(5)
}, 60000)
