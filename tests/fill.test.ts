import { expect, test } from 'vitest'
import { fill, inside, tiles } from '../src/blocks.ts'
test('the ground of the baked blocks, row by row, is the same as point by point', () => {
  const l = tiles!.baked
  let a = 1e9,
    b = 1e9,
    c = -1e9,
    e = -1e9
  for (const p of l)
    for (let i = 0; i < p.length; i += 2) {
      a = Math.min(a, p[i])
      c = Math.max(c, p[i])
      b = Math.min(b, p[i + 1])
      e = Math.max(e, p[i + 1])
    }
  const x = a - 4,
    y = b - 4,
    w = Math.ceil((c - x) / 2) + 3,
    h = Math.ceil((e - y) / 2) + 3,
    g = new Uint8Array(w * h),
    t0 = performance.now()
  fill(l, g, x, y, w, h, 2)
  const t1 = performance.now()
  let bad = 0,
    on = 0
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const v = inside(l, x + i * 2, y + j * 2) ? 1 : 0
      on += v
      if (v !== g[j * w + i]) bad++
    }
  console.log(
    w,
    h,
    'outlines',
    l.length,
    'corners',
    l.reduce((s, p) => s + p.length / 2, 0),
    'on',
    on,
    'new ms',
    (t1 - t0).toFixed(1),
    'old ms',
    (performance.now() - t1).toFixed(0),
  )
  expect(bad).toBe(0)
  expect(on).toBeGreaterThan(1000)
})
