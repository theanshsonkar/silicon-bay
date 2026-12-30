import { expect, test } from 'vitest'
import { Pace } from '../src/pace.ts'
/** the time stamps of a browser: a steady screen, trembling stamps, now and then a missed picture */
function run(
  rate: number,
  seconds: number,
  o: { round?: boolean; tremble?: number; miss?: number; slow?: number } = {},
): { dt: number[]; real: number[]; pace: Pace } {
  const p = new Pace(),
    dt: number[] = [],
    real: number[] = []
  let beat = 0,
    was = 0,
    s = 7
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647
  while (beat / rate < seconds) {
    beat += o.slow ?? (rnd() < (o.miss ?? 0) ? 2 : 1)
    let t = 5000 + (beat * 1000) / rate + (rnd() - 0.5) * 2 * (o.tremble ?? 0)
    if (o.round) t = Math.round(t)
    const d = p.step(t)
    if (was) {
      dt.push(d)
      real.push(beat / rate - was)
    }
    was = beat / rate
  }
  return { dt, real, pace: p }
}
const late = (v: number[]): number[] => v.slice(60),
  sum = (v: number[]): number => v.reduce((a, b) => a + b, 0)
test('60, 90 and 120 pictures a second, stamps rounded to milliseconds or trembling: every step is even within 5 in a hundred, and the clock stays right', () => {
  for (const rate of [60, 59.94, 90, 120, 50])
    for (const o of [{ round: true }, { tremble: 1.5 }, { round: true, tremble: 2 }]) {
      const { dt, real } = run(rate, 60, o)
      for (const d of late(dt)) expect(Math.abs(d * rate - 1), `${rate}`).toBeLessThan(0.045)
      expect(Math.abs(sum(dt) - sum(real)), `${rate} in all`).toBeLessThan(0.07)
    }
})
test('a missed picture counts double, the ones round it do not change', () => {
  const { dt, real } = run(60, 60, { round: true, miss: 0.03 })
  for (let i = 60; i < dt.length; i++) expect(Math.abs(dt[i] - real[i]) * 60).toBeLessThan(0.05)
})
test('a computer that always takes two beats runs evenly at half the rate', () => {
  const { dt, pace } = run(60, 20, { round: true, slow: 2 })
  expect(pace.beat).toBeCloseTo(1 / 30, 5)
  for (const d of late(dt)) expect(Math.abs(d * 30 - 1)).toBeLessThan(0.03)
})
test('after a break nothing jumps', () => {
  const p = new Pace()
  let t = 1000
  for (let i = 0; i < 100; i++) p.step((t += 1000 / 60))
  expect(p.step((t += 180))).toBeLessThan(0.06)
  expect(p.step((t += 16.7))).toBeLessThan(0.04)
  expect(p.step((t += 5000))).toBeLessThan(0.02)
  expect(p.step((t += 16.7))).toBeCloseTo(1 / 60, 3)
  p.rest()
  expect(p.step((t += 9000))).toBe(0)
})
test('every second beat: even too, and nothing gets lost', () => {
  const p = new Pace()
  p.every = 2
  let t = 5000,
    sum = 0,
    n = 0
  for (let i = 0; i < 1200; i++) {
    const d = p.step(Math.round((t += 1000 / 120)))
    if (d) {
      sum += d
      n++
      if (i > 200) expect(Math.abs(d * 60 - 1)).toBeLessThan(0.03)
    }
  }
  expect(n).toBeGreaterThan(597)
  expect(Math.abs(sum - 10)).toBeLessThan(0.07)
})
