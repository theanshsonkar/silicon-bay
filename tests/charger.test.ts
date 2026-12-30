import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { boxesTouch } from '../src/sim/geom.ts'
import { CHARGING, IDLE } from '../src/sim/charger.ts'
import { Judge, run } from './tools.ts'
const city = readMap('city')
test('charging place: cars turn in, charge 20 to 40 s and drive on; nothing touches, nobody waits long', () => {
  const w = new World(city, { seed: 4 }),
    j = new Judge(w),
    q = w.chargers[0],
    D = q.def,
    T = w.traffic,
    bad: string[] = [],
    times: number[] = []
  let t0 = 0,
    was = IDLE,
    jump = 0,
    turn = 0,
    longest = 0,
    begun = 0
  const near = { car: 9, post: 9 }
  run(w, 2400, j, 5, () => {
    if (q.state === CHARGING && was !== CHARGING) t0 = w.time
    if (was === CHARGING && q.state !== CHARGING) times.push(w.time - t0)
    if (was === IDLE && q.state !== IDLE) begun = w.time
    if (q.state !== IDLE) longest = Math.max(longest, w.time - begun)
    was = q.state
    const c = q.car
    if (c < 1 || T.mode[c] !== 3) return
    jump = Math.max(jump, Math.hypot(T.X[c] - T.PX[c], T.Y[c] - T.PY[c]) * 30)
    turn = Math.max(turn, Math.abs(T.H[c] - T.PH[c]) * 30)
    for (const m of [0.3, 0.15, 0]) {
      for (const b of D.bays)
        if (
          b.car &&
          boxesTouch(T.X[c], T.Y[c], T.H[c], T.half[c] + m, T.wide[c] + m, b.at[0], b.at[1], b.heading, 2.15, 0.92)
        ) {
          near.car = Math.min(near.car, m)
          if (!m)
            bad.push(
              `${w.time.toFixed(1)} s: touches a parked car at ${T.X[c].toFixed(1)},${T.Y[c].toFixed(1)}, state ${q.state}`,
            )
        }
      for (const p of D.posts)
        if (boxesTouch(T.X[c], T.Y[c], T.H[c], T.half[c] + m, T.wide[c] + m, p[0], p[1], 0, 0.25, 0.25)) {
          near.post = Math.min(near.post, m)
          if (!m) bad.push('touches a post')
        }
    }
  })
  console.log(
    `${q.count} visitors in 40 min, charging ${Math.min(...times).toFixed(0)} to ${Math.max(...times).toFixed(0)} s, one visit at most ${longest.toFixed(0)} s, fastest ${jump.toFixed(1)} m/s, turn ${(turn * 57.3).toFixed(0)} degrees/s, room to parked cars under ${near.car}, longest stand ${j.longest.toFixed(0)} s ${j.longestWho}`,
  )
  expect(bad.slice(0, 4)).toEqual([])
  expect(j.carsTouch.slice(0, 4)).toEqual([])
  expect(j.peopleHit.slice(0, 4)).toEqual([])
  expect(q.count).toBeGreaterThan(10)
  expect(times.every(t => t > 19.9 && t < 40.2)).toBe(true)
  expect(jump).toBeLessThan(8)
  expect(j.longest).toBeLessThan(120)
}, 60000)
