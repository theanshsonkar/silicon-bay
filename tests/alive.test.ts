import { expect, test } from 'vitest'
import { doubted, keptOf, read } from '../src/alive.ts'
import { after, WITHIN } from '../src/again.ts'
import { LAST } from '../src/view/steps.ts'

const place = { play: 'tour', clock: 0, x: 5, y: 6, h: 1, wheel: false, view: 'behind' as const, stop: -1, bird: null },
  sign = (t: number, step = 0, lost: number[] = []): string => JSON.stringify({ t, place, step, lost })
test('a fresh sign means the page died; an old, broken or missing one means nothing', () => {
  expect(read(sign(1000), 5000)?.place?.x).toBe(5)
  expect(read(sign(1000), 1000 + 700_000)).toBeNull()
  expect(read(sign(9000), 5000)).toBeNull()
  for (const t of [
    null,
    '',
    '{',
    '{}',
    '7',
    JSON.stringify({ t: 1, step: 'a', lost: [], place: null }),
    JSON.stringify({ t: 1, step: 1, lost: [null], place: null }),
    JSON.stringify({ t: 1, step: 1, lost: [], place: { x: 1 } }),
  ])
    expect(read(t, 2), String(t)).toBeNull()
})
test('the same tab is lighter at once, a newly opened one only the second time', () => {
  const s = read(sign(1000), 3000)!
  expect(doubted(s, true, 3000, WITHIN)).toBe(false)
  expect(doubted(s, false, 3000, WITHIN)).toBe(true)
  expect(doubted(read(sign(20_000, 0, [3000]), 21_000)!, false, 21_000, WITHIN)).toBe(false)
  expect(doubted(read(sign(400_000, 0, [3000]), 401_000)!, false, 401_000, WITHIN)).toBe(true)
})
test('a phone that dies again and again ends with a button, not in a circle', () => {
  let step = 0,
    lost: number[] = [],
    n = 0,
    again = true
  while (again && n < 20) {
    const now = 10_000 * ++n,
      q = after(keptOf(read(sign(now - 500, step, lost), now)!), Math.max(step, 2), LAST, place, now)
    step = q.kept.step
    lost = q.kept.lost
    again = q.again
    if (n === 1) expect(step).toBe(3)
  }
  expect(again).toBe(false)
  expect(n).toBeLessThanOrEqual(5)
  expect(step).toBe(LAST)
})
