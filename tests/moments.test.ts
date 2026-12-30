import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { Rig } from '../src/cam/rig.ts'
import { Show } from '../src/show/show.ts'
import { Moments } from '../src/show/moments.ts'
import { CATCH, COUNT } from '../src/show/launch.ts'
test('moments for the sound: the opening, the first stop and the rocket come once each and in order', () => {
  const w = new World(readMap('city'), { seed: 1 }),
    s = new Show(w),
    r = new Rig(w, undefined, s.growth),
    m = new Moments(w, s, r),
    got: [string, number][] = []
  r.aspect = 16 / 9
  r.launch = q => s.forVisit(q)
  r.choose('seat')
  r.start('intro')
  m.on = n => {
    got.push([n, r.play === 'intro' ? r.clock : w.time])
  }
  for (
    let i = 0;
    i <
    30 *
      72 /* the opening now ends with the walk round the cab, and how the traffic lies moves the first stop by a second or two: all of the rocket must fit in */;
    i++
  ) {
    w.advance(1 / 30 + 1e-9)
    s.step(1 / 30, r)
    r.update(1 / 30)
    m.step()
  }
  const names = got.map(g => g[0])
  console.log(got.map(g => `${g[0]} ${g[1].toFixed(1)}`).join(', '))
  expect(names).toEqual([
    'bridge-towers',
    'bridge-cables',
    'bridge-deck',
    'letters-rise',
    'bridge-closed',
    'letters-sink',
    'camera-out',
    'countdown',
    'ignition',
    'gone',
    'return',
    'catch',
    'camera-back',
  ])
  const at = (n: string): number => got.find(g => g[0] === n)![1]
  expect(at('ignition') - at('countdown')).toBeCloseTo(COUNT - 0.7, 0)
  expect(at('catch') - at('countdown')).toBeCloseTo(CATCH, 0)
  expect(at('countdown')).toBeGreaterThan(at('camera-out'))
})
