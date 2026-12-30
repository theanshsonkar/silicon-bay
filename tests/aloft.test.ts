import { expect, test } from 'vitest'
import { Rig, type View } from '../src/cam/rig.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { readMap } from '../tools/city-files.ts'
/** What can be seen from the street is no guide for a camera high over the city: on those ways the picture side must draw everything (rig.aloft), or up to a third of the picture stays white. */
const city = readMap('city'),
  net = new Net(city),
  DT = 1 / 30
test('on every way between the sky and the street, also when it is broken off or turned round, the rig says that it is aloft; soon after it has landed no more', () => {
  const w = new World(city, { net }),
    r = new Rig(w)
  r.choose('behind')
  r.start('tour')
  let high = 0
  const run = (s: number): void => {
    for (let i = 0; i < s / DT; i++) {
      w.advance(DT)
      r.update(DT)
      if (!r.flat && r.ez > 60) {
        high++
        expect(r.aloft, `${r.showing} ${r.ez.toFixed(0)} m up`).toBe(true)
      }
    }
  }
  for (const v of ['behind', 'seat', 'drone', 'wheel', 'street'] as View[])
    for (const cut of [5, 0.4, 1.1]) {
      r.whole()
      run(5)
      expect(r.flat).toBe(true)
      r.choose(v)
      run(cut)
      r.whole()
      run(cut)
      r.choose(v)
      run(6)
      if (r.visit) {
        r.leave()
        run(5)
      }
      if (!r.visit && !r.flying) {
        expect(r.flat).toBe(false)
        expect(r.aloft, v).toBe(false)
      }
    }
  r.whole()
  run(5)
  expect(r.peek('uber')).toBe(true)
  run(4)
  expect(r.aloft).toBe(false)
  r.choose('bird')
  run(6)
  expect(r.flat).toBe(true)
  expect(high).toBeGreaterThan(200)
})
test('ways that stay down keep the lists: they are what makes the ride light', () => {
  const w = new World(city, { net }),
    r = new Rig(w)
  r.visits = false
  r.choose('behind')
  r.start('tour')
  for (const v of ['drone', 'seat', 'behind', 'drone', 'behind'] as View[]) {
    r.choose(v)
    for (let i = 0; i < 120; i++) {
      w.advance(DT)
      r.update(DT)
      expect(r.aloft).toBe(false)
    }
  }
})
