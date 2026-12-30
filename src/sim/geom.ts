import type { P2, P3 } from './mapformat.ts'

export const TAU = Math.PI * 2
export const wrap = (a: number): number => a - TAU * Math.round(a / TAU)
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

/** A line sampled at equal steps. */
export interface Line {
  n: number
  len: number
  step: number
  x: Float64Array
  y: Float64Array
  z: Float64Array
}

/** Curve through points (centripetal enough for map use: uniform Catmull-Rom on dense points). */
export function smoothPoints(p: P3[], closed: boolean, n = 10): P3[] {
  const o: P3[] = [],
    L = p.length,
    g = (i: number): P3 => (closed ? p[((i % L) + L) % L] : p[clamp(i, 0, L - 1)])
  for (let i = 0; i < (closed ? L : L - 1); i++) {
    const a = g(i - 1),
      b = g(i),
      c = g(i + 1),
      d = g(i + 2)
    for (let j = 0; j < n; j++) {
      const t = j / n,
        f = (k: 0 | 1 | 2): number => {
          const A = a[k] ?? 0,
            B = b[k] ?? 0,
            C = c[k] ?? 0,
            D = d[k] ?? 0
          return 0.5 * (2 * B + (C - A) * t + (2 * A - 5 * B + 4 * C - D) * t * t + (3 * B - A - 3 * C + D) * t * t * t)
        }
      o.push([f(0), f(1), f(2)])
    }
  }
  o.push(closed ? o[0] : p[L - 1])
  return o
}

/** Samples a polyline at equal steps close to `want`. */
export function resample(p: P3[], want: number): Line {
  const m = p.length,
    acc = new Float64Array(m)
  for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
  const len = acc[m - 1],
    n = Math.max(2, Math.round(len / want) + 1),
    step = len / (n - 1)
  const x = new Float64Array(n),
    y = new Float64Array(n),
    z = new Float64Array(n)
  for (let i = 0, k = 1; i < n; i++) {
    const s = Math.min(len, i * step)
    while (k < m - 1 && acc[k] < s) k++
    const q = acc[k] - acc[k - 1],
      t = q > 1e-9 ? (s - acc[k - 1]) / q : 0,
      a = p[k - 1],
      b = p[k]
    x[i] = a[0] + (b[0] - a[0]) * t
    y[i] = a[1] + (b[1] - a[1]) * t
    z[i] = (a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * t
  }
  return { n, len, step, x, y, z }
}
export const linePoints = (l: Line): P3[] => Array.from({ length: l.n }, (_, i) => [l.x[i], l.y[i], l.z[i]] as P3)

export function lineAt(l: Line, s: number): [number, number, number, number] {
  const f = clamp(s / l.step, 0, l.n - 1),
    i = Math.min(l.n - 2, Math.floor(f)),
    t = f - i
  return [
    l.x[i] + (l.x[i + 1] - l.x[i]) * t,
    l.y[i] + (l.y[i + 1] - l.y[i]) * t,
    l.z[i] + (l.z[i + 1] - l.z[i]) * t,
    headingAt(l, s),
  ]
}
/** Direction from the neighbours of s, smooth between samples. */
export function headingAt(l: Line, s: number): number {
  const f = clamp(s / l.step, 0, l.n - 1),
    i = Math.min(l.n - 2, Math.floor(f)),
    h0 = nodeHeading(l, i),
    h1 = nodeHeading(l, i + 1)
  return h0 + wrap(h1 - h0) * (f - i)
}
export function nodeHeading(l: Line, i: number): number {
  const a = Math.max(0, i - 1),
    b = Math.min(l.n - 1, i + 1)
  return Math.atan2(l.y[b] - l.y[a], l.x[b] - l.x[a])
}
/** Nearest place on a line: [s, distance]. */
export function project(l: Line, x: number, y: number): [number, number] {
  let bs = 0,
    bd = Infinity
  for (let i = 0; i < l.n - 1; i++) {
    if (bd < 1e8) {
      const jump = Math.floor((Math.sqrt((x - l.x[i]) ** 2 + (y - l.y[i]) ** 2) - bd) / l.step) - 1
      if (jump > 0) {
        i += jump - 1
        continue
      }
    } // too far away to be nearer
    const ax = l.x[i],
      ay = l.y[i],
      dx = l.x[i + 1] - ax,
      dy = l.y[i + 1] - ay,
      q = dx * dx + dy * dy
    const t = q > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / q, 0, 1) : 0,
      ex = ax + dx * t - x,
      ey = ay + dy * t - y,
      d = Math.sqrt(ex * ex + ey * ey)
    if (d < bd) {
      bd = d
      bs = (i + t) * l.step
    }
  }
  return [bs, bd]
}
/** Line at a sideways distance, positive = to the right of the direction. */
export function offsetLine(l: Line, s0: number, s1: number, right: number, step = 0.5): Line {
  const back = s1 < s0,
    n = Math.max(2, Math.ceil(Math.abs(s1 - s0) / 0.5) + 1),
    p: P3[] = []
  for (let i = 0; i < n; i++) {
    const q = lineAt(l, s0 + ((s1 - s0) * i) / (n - 1)),
      h = q[3] + (back ? Math.PI : 0)
    p.push([q[0] + Math.sin(h) * right, q[1] - Math.cos(h) * right, q[2]])
  }
  return resample(p, step)
}
export function inPoly(p: P2[], x: number, y: number): boolean {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c
  return c
}
export function polyDist(p: P2[], x: number, y: number): number {
  let d = Infinity
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const dx = p[i][0] - p[j][0],
      dy = p[i][1] - p[j][1],
      q = dx * dx + dy * dy,
      t = q > 0 ? clamp(((x - p[j][0]) * dx + (y - p[j][1]) * dy) / q, 0, 1) : 0
    const ex = p[j][0] + dx * t - x,
      ey = p[j][1] + dy * t - y
    d = Math.min(d, ex * ex + ey * ey)
  }
  d = Math.sqrt(d)
  return inPoly(p, x, y) ? -d : d
}
export function centroid(p: P2[]): P2 {
  let a = 0,
    x = 0,
    y = 0
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const c = p[j][0] * p[i][1] - p[i][0] * p[j][1]
    a += c
    x += (p[j][0] + p[i][0]) * c
    y += (p[j][1] + p[i][1]) * c
  }
  return Math.abs(a) < 1e-9 ? p[0] : [x / (3 * a), y / (3 * a)]
}
/** Do two boxes on the ground touch? Half length, half width. Four axes, no objects. */
export function boxesTouch(
  ax: number,
  ay: number,
  ah: number,
  al: number,
  aw: number,
  bx: number,
  by: number,
  bh: number,
  bl: number,
  bw: number,
): boolean {
  const dx = bx - ax,
    dy = by - ay,
    r = al + aw + bl + bw
  if (dx * dx + dy * dy > r * r) return false
  const ca = Math.cos(ah),
    sa = Math.sin(ah),
    cb = Math.cos(bh),
    sb = Math.sin(bh),
    c = Math.abs(ca * cb + sa * sb),
    s = Math.abs(ca * sb - sa * cb)
  if (Math.abs(dx * ca + dy * sa) > al + bl * c + bw * s) return false
  if (Math.abs(-dx * sa + dy * ca) > aw + bl * s + bw * c) return false
  if (Math.abs(dx * cb + dy * sb) > bl + al * c + aw * s) return false
  return Math.abs(-dx * sb + dy * cb) <= bw + al * s + aw * c
}
/** Length of a vector. Math.hypot is slower and leaves a number on the heap at every call. */
export function dist(x: number, y: number): number {
  return Math.sqrt(x * x + y * y)
}
