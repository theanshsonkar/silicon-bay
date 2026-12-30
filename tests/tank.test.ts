import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { Show } from '../src/show/show.ts'
import { DRINK } from '../src/show/tank.ts'

test('water tower: sinks slowly, faster while a question rises, a truck fills it, all from the time alone', () => {
  const s = new Show(new World(readMap('city'), { seed: 1 })),
    k = s.tanks.find(k => k.building === 'openai')!,
    v = s.chimneys.vents.find(v => v.building === 'openai')!
  expect(k).toBeTruthy()
  let low = 1,
    high = 0,
    was = k.at(100).level,
    slow = 0,
    fast = 0,
    fills = 0,
    wasUp = false
  const dt = 0.05
  for (let t = 100; t < 500; t += dt) {
    const L = k.at(t).level,
      d = (L - was) / dt
    was = L
    low = Math.min(low, L)
    high = Math.max(high, L)
    expect(Math.abs(d)).toBeLessThan(0.4)
    const up = d > 0.02
    if (up && !wasUp) fills++
    wasUp = up
    if (up) expect(k.truck).toBeGreaterThan(0.98)
    if (k.level < 0.97 && k.hose === 0) {
      const j = Math.floor(t / v.every - v.phase),
        age = t - (j + v.phase) * v.every
      if (k.drinking) {
        fast = Math.max(fast, -d)
        const p = s.chimneys.labels[v.labels[j % v.labels.length]]
        expect(age).toBeLessThan(DRINK + dt)
        expect('text' in p && p.text !== '...').toBe(true)
      } else if (age > DRINK + 0.1) slow = Math.max(slow, -d)
    }
  }
  console.log(
    `tank: ${low.toFixed(2)} to ${high.toFixed(2)}, slow ${(slow * 100).toFixed(2)} %/s, while asked ${(fast * 100).toFixed(2)} %/s, filled ${fills} times in 400 s`,
  )
  expect(low).toBeGreaterThan(0.05)
  expect(low).toBeLessThan(0.35)
  expect(high).toBeGreaterThan(0.98)
  expect(fast).toBeGreaterThan(slow * 2)
  expect(fills).toBeGreaterThan(2)
  const a = k.at(321.5).level
  k.at(7)
  expect(k.at(321.5).level).toBe(a)
})
