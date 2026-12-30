import { expect, test } from 'vitest'
import { Rig } from '../src/cam/rig.ts'
import { World } from '../src/sim/world.ts'
import { DRIVE } from '../src/sim/cab.ts'
import { after, goBack, placeOf, TIMES, WITHIN } from '../src/again.ts'
import { LAST } from '../src/view/steps.ts'
import { Net } from '../src/sim/net.ts'
import { readMap } from '../tools/city-files.ts'

const city = readMap('city'),
  net = new Net(city)
const start = (): [World, Rig] => {
    const w = new World(city, { net }),
      r = new Rig(w)
    r.choose('seat')
    r.start('tour')
    return [w, r]
  },
  run = (w: World, r: Rig, s: number): void => {
    for (let i = 0; i < s * 30; i++) {
      w.advance(1 / 30)
      r.update(1 / 30)
    }
  }
test('after a loss the cab, the view and the wheel are where they were', () => {
  const [w, r] = start()
  run(w, r, 1)
  w.cab.place(w.net.lines[w.net.stops[4].lane].x[4], w.net.lines[w.net.stops[4].lane].y[4], null)
  run(w, r, 2)
  if (r.visit) r.leave()
  for (const view of ['seat', 'behind', 'drone'] as const) {
    r.choose(view)
    run(w, r, 1)
    if (r.visit) {
      r.leave()
      run(w, r, 3)
    }
    const p = JSON.parse(JSON.stringify(placeOf(w, r))),
      [w2, r2] = start()
    goBack(w2, r2, p)
    expect(Math.hypot(w2.cab.x - w.cab.x, w2.cab.y - w.cab.y), view).toBeLessThan(6)
    expect(r2.view).toBe(view)
  }
  w.cab.take()
  run(w, r, 0.5)
  const p = placeOf(w, r),
    [w2, r2] = start()
  goBack(w2, r2, p)
  expect(w2.cab.mode).toBe(DRIVE)
})
test('from above the same piece of the city is shown again', () => {
  const [w, r] = start()
  r.choose('bird')
  run(w, r, 2)
  r.zoom(0.5, 0.1, 0.1)
  run(w, r, 2)
  const p = placeOf(w, r),
    [w2, r2] = start()
  goBack(w2, r2, p)
  run(w2, r2, 0.5)
  expect(p.bird).not.toBeNull()
  expect(r2.bird.x).toBeCloseTo(p.bird!.x, 0)
  expect(r2.bird.y).toBeCloseTo(p.bird!.y, 0)
  expect(r2.bird.tall).toBeCloseTo(p.bird!.tall, 0)
})
test('a stop that was cut short is shown again', () => {
  const [w, r] = start()
  let n = 0
  while (!(r.visit && r.showing === 'visit') && n++ < 6000) {
    w.advance(1 / 30)
    r.update(1 / 30)
  }
  const def = r.visit!.def,
    p = placeOf(w, r)
  expect(p.stop).toBeGreaterThanOrEqual(0)
  const [w2, r2] = start()
  goBack(w2, r2, p)
  n = 0
  while (!r2.visit && n++ < 1200) {
    w2.advance(1 / 30)
    r2.update(1 / 30)
  }
  expect(r2.visit?.def.at).toBe(def.at)
})
test('never an endless loop of loading: a step lower each time, then a button', () => {
  let k = null as ReturnType<typeof after>['kept'] | null,
    step = 0,
    n = 0
  for (; n < 50; n++) {
    const q = after(k, step, LAST, null, 1000 * n)
    k = q.kept
    step = k.step
    if (!q.again) break
  }
  expect(n).toBe(Math.max(LAST, TIMES - 1))
  expect(step).toBe(LAST)
  expect(after(k, LAST, LAST, null, 60_000 + WITHIN).again).toBe(true) // long after it, one more loss is nothing special
})
test('lost twice in the opening: the ride comes instead', () => {
  const p = { play: 'intro', clock: 4, x: 0, y: 0, h: 0, wheel: false, view: 'seat' as const, stop: -1, bird: null },
    a = after(null, 0, LAST, p, 0)
  expect(a.kept.place!.play).toBe('intro')
  expect(after(a.kept, 1, LAST, p, 9000).kept.place!.play).toBe('tour')
})
