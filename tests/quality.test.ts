// A step for above and one for the road, nothing counted in flight, two seconds of lack, half a minute of reserve, two changes a minute. The older tests hold in this sense.
import { expect, test } from 'vitest'
import { ABOVE, Lately, Quality, ROAD, type Scene } from '../src/view/quality.ts'
type Beat = { t: number; k: number; s: Scene; every: number; beats: number; n: number }
/** a device: what one picture costs in seconds at each step, from above and on the road (20 seconds each in turns, two of flight between); screen: turns a second */
function ride(
  cost: (k: number, s: Scene, t: number, fine: boolean) => number,
  o: {
    screen?: number
    seconds?: number
    free?: (t: number) => boolean
    road?: number
    above?: number
    best?: [number, number]
    only?: Scene
  } = {},
) {
  const q = new Quality(o.road ?? 1, o.above ?? 0, o.best),
    beat = 1 / (o.screen ?? 60),
    log: Beat[] = []
  let t = 0
  q.share(1, 5.6e6)
  while (t < (o.seconds ?? 60)) {
    const p = t % 44,
      s: Scene = o.only ?? (p < 20 ? 0 : p < 22 ? 2 : p < 42 ? 1 : 2),
      k = q.level[s ? 1 : 0],
      c = cost(k, s, t, q.fine),
      beats = Math.max(q.every, Math.ceil(c / beat - 0.02))
    t += beats * beat
    q.step(beats * beat, beat, beats - q.every, c, s, o.free ? o.free(t) : s === 2)
    log.push({ t, k: q.level[s ? 1 : 0], s, every: q.every, beats, n: q.changes })
  }
  return { q, log }
}
const lateAfter = (log: Beat[], from: number): number => {
  const l = log.filter(v => v.t > from && v.s !== 2)
  return l.filter(v => v.beats > v.every).length / l.length
}
const changes = (log: Beat[], s: Scene): number[] => {
  const l = log.filter(v => v.s === s),
    out: number[] = []
  for (let i = 1; i < l.length; i++) if (l[i].k !== l[i - 1].k) out.push(l[i].t)
  return out
}
const dots = (s: 0 | 1, k: number, all: number): number =>
  Math.min((s ? ROAD : ABOVE)[k].dots, all * (s ? ROAD : ABOVE)[k].share ** 2)
test('a strong computer goes up to the finest picture and stays there', () => {
  const { q, log } = ride(() => 0.006, { seconds: 240 })
  expect(q.level).toEqual([0, 0])
  expect(q.fine).toBe(true)
  expect(lateAfter(log, 0)).toBe(0)
})
test('an M1 laptop (5.6 million dots): from above always all dots and four values, on the road the budget, and nothing changes any more', () => {
  // measured: 11 to 13 ms from above, 14.3 on the road with 4.04 million dots, 17.3 with 5.6
  const { q, log } = ride((k, s) => (s === 2 ? 0.045 : s ? (6.5 + 1.93 * dots(1, k, 5.6)) / 1000 : 0.013), {
    seconds: 400,
  })
  expect(q.level[0]).toBe(0)
  expect(q.level[1]).toBe(1)
  expect(changes(log, 0)).toHaveLength(0)
  expect(q.changes).toBeLessThanOrEqual(2)
  expect(lateAfter(log, 0)).toBe(0)
})
test('a flight counts for nothing, however slow it is', () => {
  const { q } = ride(
    (_, s) => (s === 2 ? 0.06 : 0.0145) /* .012 before: with that much to spare it now rightly tries all the dots */,
    { seconds: 200 },
  )
  expect(q.level).toEqual([0, 1])
  expect(q.changes).toBe(0)
})
test('single late pictures and a slow second change nothing', () => {
  let n = 0
  const { q } = ride((_, _s, t) => (++n % 25 === 0 || t % 30 < 1 ? 0.024 : 0.013), { seconds: 200 })
  expect(q.changes).toBe(0)
})
test('one step at a time, at most two changes in any minute', () => {
  const { log, q } = ride(() => 0.04, { seconds: 200, free: () => true })
  const all: number[] = []
  for (let i = 1; i < log.length; i++) if (log[i].n !== log[i - 1].n) all.push(log[i].t)
  expect(q.changes).toBeGreaterThan(3)
  for (let i = 2; i < all.length; i++) expect(all[i] - all[i - 2]).toBeGreaterThan(59)
  for (const s of [0, 1] as const) {
    const l = log.filter(v => v.s === s)
    for (let i = 1; i < l.length; i++) expect(Math.abs(l[i].k - l[i - 1].k)).toBeLessThan(2)
  }
})
test('a computer at its edge comes down by as few steps as it needs, and then every picture is on time', () => {
  const cost = (k: number): number => 0.004 + (0.005 * dots(1, k, 5)) / 1
  const { q, log } = ride((k, s) => (s === 1 ? cost(k) : 0.01), { seconds: 400 })
  expect(cost(q.level[1])).toBeLessThan(1 / 60)
  expect(cost(q.level[1] - 1)).toBeGreaterThan(0.0161)
  expect(lateAfter(log, 180)).toBeLessThan(0.02)
})
test('it does not swing: what was too much is not tried again for minutes', () => {
  const { log } = ride((k, s) => (s === 1 && k === 0 ? 0.018 : 0.009), { seconds: 300 })
  expect(changes(log, 1).length).toBeLessThanOrEqual(2)
})
test('a weak phone gets an even 30, no mixture', () => {
  const { q, log } = ride(() => 0.025, { seconds: 500, road: 4, above: 2, best: [2, 4] })
  expect(q.every).toBe(2)
  expect(new Set(log.filter(v => v.t > 420).map(v => v.beats)).size).toBe(1)
})
test('120 turns a second: an even 60', () => {
  const { q, log } = ride(() => 0.01, { screen: 120 })
  expect(q.every).toBe(2)
  expect(lateAfter(log, 2)).toBe(0)
})
test('saving power, the browser gives only 30: nothing gets poorer', () => {
  const { q } = ride(() => 0.007, { screen: 30, seconds: 200 })
  expect(q.level[0]).toBe(0)
  expect(q.level[1]).toBeLessThanOrEqual(1)
})
test('changes wait for a moment in which nobody sees them, but not for ever', () => {
  const a = changes(ride(() => 0.03, { seconds: 15, only: 1, free: t => t > 6 && t < 6.2 }).log, 1)[0]
  expect(a).toBeGreaterThan(6)
  expect(a).toBeLessThan(6.3)
  const b = changes(ride(() => 0.03, { seconds: 30, only: 1, free: () => false }).log, 1)[0]
  expect(b).toBeGreaterThan(8)
  expect(b).toBeLessThan(17) /* 13 before: distant things get simpler twice before any dots go */
})
test('better again only in an unseen moment', () => {
  expect(changes(ride(() => 0.005, { seconds: 200, only: 1, road: 3, free: () => false }).log, 1)).toHaveLength(0)
})
test('after a loss of memory never better than allowed', () => {
  const { q } = ride(() => 0.004, { best: [2, 4], seconds: 300 })
  expect(q.level).toEqual([2, 4])
})
test('one buffer for both: four values as long as one of them has them, the other then gets fewer dots', () => {
  const q = new Quality(4, 0)
  expect(q.fine).toBe(true)
  expect(q.share(1, 5.6e6)).toBeLessThan(new Quality(4, 2).share(1, 5.6e6))
  expect(q.share(0, 5.6e6)).toBe(1)
  expect(new Quality(1, 0).share(1, 5.6e6) ** 2 * 5.6).toBeCloseTo(4.1, 5)
})
test('the last minute: pictures and long ones of each scene, older ones forgotten', () => {
  const l = new Lately()
  for (let t = 0; t < 100000; t += 20) l.add(t < 50000 ? 0 : 1, t % 200 ? 16 : 30, t)
  const [a] = l.of(0, 99999),
    [b, o] = l.of(1, 99999)
  expect(a).toBe(500)
  expect(b).toBe(2500)
  expect(o).toBe(250)
  expect(l.of(2, 99999)).toEqual([0, 0])
})
// measured: normal use stood at 68 % of the dots although 85 % run evenly, and it never tried
test('an M1 laptop on too low a step finds the way up to 85 % again, and no further', () => {
  const q = ride((k, s) => (s === 2 ? 0.045 : s ? (6.5 + 1.93 * dots(1, k, 5.6)) / 1000 : 0.013), {
    seconds: 500,
    road: 3,
  }).q
  q.share(1, 5.6e6)
  expect(q.level[1]).toBe(1)
})
// measured: triangles set the time on the road, the dots went for nothing
test('a strong computer that is a little behind: first distant things get simpler, then dots, never under about two thirds each way; far behind it goes lower, and so does a weak one', () => {
  const run = (firm: boolean, c: number): Quality => {
    const q = new Quality(1, 0, [0, 0], firm),
      beat = 1 / 60
    q.share(1, 5.6e6)
    for (let t = 0; t < 400;) {
      const k = Math.ceil(c / beat - 0.02)
      t += k * beat
      q.step(k * beat, beat, k - 1, c, 1, t % 10 < 1)
      if (q.level[1] > 1) expect(q.detail).toBe(2)
    }
    return q
  }
  const q = run(true, 0.02)
  expect(q.level[1]).toBe(3)
  expect(q.share(1, 5.6e6)).toBeGreaterThan(0.63)
  expect(run(true, 0.04).level[1]).toBeGreaterThan(5)
  expect(run(false, 0.02).level[1]).toBeGreaterThan(5)
  expect(new Quality(6, 0, [0, 0], true).level[1]).toBe(3)
})
test('on the road it climbs back within seconds once there is time again, and the ride begins afresh', () => {
  const q = new Quality(3, 0, [0, 0], true),
    beat = 1 / 60
  q.share(1, 5.6e6)
  let at = 0
  for (let t = 0; t < 30 && !at; t += beat) {
    q.step(beat, beat, 0, 0.009, 1, true)
    if (q.level[1] < 3) at = t
  }
  expect(at).toBeGreaterThan(5)
  expect(at).toBeLessThan(10)
  q.detail = 2
  q.afresh()
  expect(q.detail).toBe(0)
})
/** a phone card that saves power: on time, but always seemingly busy. room: the finest step it can really carry */
const phone = (q: Quality, seconds: number, room: () => number): number => {
  let late = 0,
    n = 0
  for (let t = 0; t < seconds; t += 1 / 60, n++) {
    const over = q.level[1] < room() && n % 3 === 0
    if (over) late++
    q.step(1 / 60, 1 / 60, over ? 1 : 0, 0.0163, 1, n % 900 < 60)
  }
  return late / n
}
test('a phone whose card always seems busy keeps its sharp picture while every picture comes in time', () => {
  const q = new Quality(4, 2, [2, 4], false, true)
  q.share(1, 2.3e6)
  expect(phone(q, 600, () => 0)).toBe(0)
  expect(q.level[1]).toBe(4)
})
test('a phone goes down when pictures come late, comes back when they do not, and does not swing', () => {
  const q = new Quality(4, 2, [2, 4], false, true)
  q.share(1, 2.3e6)
  phone(q, 90, () => 6)
  expect(q.level[1]).toBeGreaterThanOrEqual(6)
  phone(q, 400, () => 0)
  expect(q.level[1]).toBe(4)
  phone(q, 90, () => 5)
  const had = q.changes
  expect(phone(q, 600, () => 5)).toBeLessThan(0.02)
  expect(q.changes - had).toBeLessThanOrEqual(8)
})
