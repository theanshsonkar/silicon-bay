import type { MapFile, P2 } from '../sim/mapformat.ts'
import { centroid, inPoly, polyDist } from '../sim/geom.ts'
import type { Net } from '../sim/net.ts'
/** The big letters after the opening: flat beds in the shape of the letters, full of flowers, with benches round them. Places only, no pictures. */
export interface Bench {
  x: number
  y: number
  /** the way one looks from it */ h: number
  /** who sits where along the bench, metres from its middle */ sits: number[]
}
/** The same outline, d metres further in. */
export function inset(p: P2[], d: number): P2[] {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    a += p[i][0] * q[1] - q[0] * p[i][1]
  }
  const s = a > 0 ? 1 : -1,
    n = p.length
  return p.map((q, i) => {
    const u = p[(i + n - 1) % n],
      w = p[(i + 1) % n],
      k = (a: P2, b: P2): P2 => {
        const x = b[0] - a[0],
          y = b[1] - a[1],
          l = Math.hypot(x, y) || 1
        return [(-y / l) * s, (x / l) * s]
      },
      e = k(u, q),
      f = k(q, w),
      c = Math.max(0.35, (1 + e[0] * f[0] + e[1] * f[1]) / 2)
    return [q[0] + ((e[0] + f[0]) / 2 / c) * d, q[1] + ((e[1] + f[1]) / 2 / c) * d]
  })
}
export class Park {
  readonly benches: Bench[] = []
  /** per letter: x, y, size, colour number of every tuft */ readonly flowers: Float32Array[] = []
  readonly letters: MapFile['buildings']
  constructor(net: Net) {
    const m = net.map,
      L = (this.letters = m.buildings.filter(b => b.kind === 'title')),
      noise = (a: number, b: number): number => {
        const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
        return q - Math.floor(q)
      }
    L.forEach((b, i) => {
      const p = inset(b.outline, 0.75),
        holes = (b.holes ?? []).map(q => inset(q, -0.75)),
        out: number[] = []
      let x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9
      for (const [x, y] of b.outline) {
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x)
        y1 = Math.max(y1, y)
      }
      let k = 0
      for (let x = x0; x < x1; x += 0.92)
        for (let y = y0; y < y1; y += 0.92) {
          k++
          const a = x + (noise(k, i) - 0.5) * 0.7,
            c = y + (noise(k, i + 40) - 0.5) * 0.7
          if (inPoly(p, a, c) && !holes.some(q => inPoly(q, a, c)))
            out.push(a, c, 0.75 + 0.5 * noise(k, 7), Math.floor(noise(k, 9) * 6))
        }
      this.flowers.push(Float32Array.from(out))
    })
    const free = (x: number, y: number, r: number): boolean =>
      L.every(q => !inPoly(q.outline, x, y) && polyDist(q.outline, x, y) > r) &&
      !m.trees.some(t => Math.hypot(t.at[0] - x, t.at[1] - y) < 1.6) &&
      !net.spots.some(s => Math.hypot(s.at[0] - x, s.at[1] - y) < 1.6 + 0.12 * s.n) &&
      net.field.at(x, y) < -2.6
    L.forEach((b, i) => {
      const c = centroid(b.outline),
        o = b.outline,
        n = o.length
      let a = 0
      for (let j = 0; j < n; j++) {
        const q = o[(j + 1) % n]
        a += o[j][0] * q[1] - q[0] * o[j][1]
      }
      const s = a > 0 ? 1 : -1
      let here = 0
      for (let j = 0; j < n && here < 3; j++) {
        const p = o[(j + i) % n],
          q = o[(j + i + 1) % n],
          l = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (l < 3.2) continue
        const nx = ((q[1] - p[1]) / l) * s,
          ny = (-(q[0] - p[0]) / l) * s,
          x = (p[0] + q[0]) / 2 + nx * 1.05,
          y = (p[1] + q[1]) / 2 + ny * 1.05
        if (
          (x - c[0]) * nx + (y - c[1]) * ny < 0 ||
          !free(x, y, 0.5) ||
          !free(x + nx * 1.4, y + ny * 1.4, 0.9) ||
          this.benches.some(q => Math.hypot(q.x - x, q.y - y) < 5)
        )
          continue
        const r = noise(i * 7 + j, 3),
          sits = r < 0.2 ? [] : r < 0.5 ? [0.45] : r < 0.85 ? [-0.5, 0.4] : [-0.75, -0.1, 0.7]
        this.benches.push({ x, y, h: Math.atan2(ny, nx), sits })
        here++
      }
    })
  }
}
