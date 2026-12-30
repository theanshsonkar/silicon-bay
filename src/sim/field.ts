import type { P2 } from './mapformat.ts'
import { clamp, polyDist, type Line } from './geom.ts'

/** Distance picture of everything that can be driven on: metres to the kerb, positive on the road. Corners are rounded with `ROUND` as in the Blender model of the city.
 *  A second picture holds the road piece of every place. */
export const ROUND = 4
const REACH = ROUND + 2
export class Field {
  readonly cell = 0.5
  readonly x0: number
  readonly y0: number
  readonly w: number
  readonly h: number
  readonly d: Float32Array
  readonly piece: Int16Array
  constructor(box: [number, number, number, number]) {
    this.x0 = Math.floor(box[0])
    this.y0 = Math.floor(box[1])
    this.w = Math.ceil((box[2] - this.x0) / this.cell) + 1
    this.h = Math.ceil((box[3] - this.y0) / this.cell) + 1
    this.d = new Float32Array(this.w * this.h).fill(-REACH)
    this.piece = new Int16Array(this.w * this.h).fill(-1)
  }
  /** Adds one road. pieceAt gives the piece number at a distance along the line. */
  addRoad(l: Line, half: number, pieceAt: (s: number) => number): void {
    const { cell, w, h, d } = this,
      r = half + REACH,
      jump = Math.max(1, Math.round(1.5 / l.step))
    const near = (this.near ??= new Float32Array(w * h).fill(1e9))
    for (let i = 0; i < l.n - 1; i += jump) {
      const j = Math.min(l.n - 1, i + jump),
        ax = l.x[i],
        ay = l.y[i],
        bx = l.x[j] - ax,
        by = l.y[j] - ay,
        q = bx * bx + by * by
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - r - this.x0) / cell)),
        i1 = Math.min(w - 1, Math.ceil((Math.max(ax, ax + bx) + r - this.x0) / cell))
      const j0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - r - this.y0) / cell)),
        j1 = Math.min(h - 1, Math.ceil((Math.max(ay, ay + by) + r - this.y0) / cell))
      for (let v = j0; v <= j1; v++)
        for (let u = i0; u <= i1; u++) {
          const px = this.x0 + u * cell - ax,
            py = this.y0 + v * cell - ay,
            t = q > 0 ? clamp((px * bx + py * by) / q, 0, 1) : 0
          const ex = px - bx * t,
            ey = py - by * t,
            m2 = ex * ex + ey * ey
          if (m2 > r * r) continue
          const m = Math.sqrt(m2)
          const k = v * w + u
          if (half - m > d[k]) d[k] = half - m
          if (m - half < near[k]) {
            near[k] = m - half
            this.piece[k] = pieceAt((i + t * (j - i)) * l.step)
          }
        }
    }
  }
  /** Makes the road wider by a place beside it. */
  addBay(p: P2[]): void {
    const b = boundsOf([p]),
      { cell: c, w, h } = this,
      i0 = Math.max(0, Math.floor((b[0] - REACH - this.x0) / c)),
      i1 = Math.min(w - 1, Math.ceil((b[2] + REACH - this.x0) / c)),
      j0 = Math.max(0, Math.floor((b[1] - REACH - this.y0) / c)),
      j1 = Math.min(h - 1, Math.ceil((b[3] + REACH - this.y0) / c))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = this.x0 + i * c,
          y = this.y0 + j * c,
          e = -polyDist(p, x, y)
        if (e > this.d[j * w + i]) this.d[j * w + i] = e
      }
  }
  /** A turning circle: everything between its island and its outer edge. */
  addCircle(cx: number, cy: number, island: number, outer: number, piece: number): void {
    const { cell: c, w, h } = this,
      R = outer + REACH,
      i0 = Math.max(0, Math.floor((cx - R - this.x0) / c)),
      i1 = Math.min(w - 1, Math.ceil((cx + R - this.x0) / c)),
      j0 = Math.max(0, Math.floor((cy - R - this.y0) / c)),
      j1 = Math.min(h - 1, Math.ceil((cy + R - this.y0) / c))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const m = Math.hypot(this.x0 + i * c - cx, this.y0 + j * c - cy),
          e = Math.min(outer - m, m - island),
          k = j * w + i
        if (e > this.d[k]) this.d[k] = e
        if (e > -REACH && this.piece[k] < 0) this.piece[k] = piece
      }
  }
  private near: Float32Array | null = null
  /** Rounds the inner corners: a place belongs to the road if no disc of radius ROUND that avoids the road can reach it. */
  finish(): void {
    const { w, h, d } = this,
      n = Math.max(w, h),
      f = new Float64Array(w * h),
      a = new Float64Array(n),
      b = new Float64Array(n),
      v = new Int32Array(n),
      z = new Float64Array(n + 1)
    for (let i = 0; i < f.length; i++) f[i] = d[i] <= -ROUND ? 0 : 1e12
    const pass = (m: number): void => {
      let k = 0
      v[0] = 0
      z[0] = -1e15
      z[1] = 1e15
      for (let q = 1; q < m; q++) {
        let s = (a[q] + q * q - a[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])
        while (s <= z[k]) {
          k--
          s = (a[q] + q * q - a[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])
        }
        k++
        v[k] = q
        z[k] = s
        z[k + 1] = 1e15
      }
      for (let q = 0, i = 0; q < m; q++) {
        while (z[i + 1] < q) i++
        b[q] = (q - v[i]) * (q - v[i]) + a[v[i]]
      }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) a[y] = f[y * w + x]
      pass(h)
      for (let y = 0; y < h; y++) f[y * w + x] = b[y]
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) a[x] = f[y * w + x]
      pass(w)
      for (let x = 0; x < w; x++) {
        const e = Math.sqrt(b[x]) * this.cell - ROUND - 0.3,
          k = y * w + x
        if (d[k] > -ROUND && e > d[k]) {
          d[k] = Math.min(e, 20)
          f[k] = -1
        }
      }
    }
    // the rounded corners were measured from cell to cell: four soft passes take the steps out
    const at: number[] = []
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (f[y * w + x] === -1) at.push(y * w + x)
    const o = new Float32Array(at.length)
    for (let i = 0; i < 5; i++) {
      at.forEach((k, j) => {
        o[j] =
          (4 * d[k] +
            2 * (d[k - 1] + d[k + 1] + d[k - w] + d[k + w]) +
            d[k - w - 1] +
            d[k - w + 1] +
            d[k + w - 1] +
            d[k + w + 1]) /
          16
      })
      at.forEach((k, j) => {
        d[k] = o[j]
      })
    }
    this.near = null
  }
  /** Metres to the kerb, positive on the road, not below -6. */
  at(x: number, y: number): number {
    const u = (x - this.x0) / this.cell,
      v = (y - this.y0) / this.cell
    if (!(u >= 0 && v >= 0 && u < this.w - 1 && v < this.h - 1)) return -REACH
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      k = j * this.w + i,
      d = this.d
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + this.w] * (1 - a) + d[k + this.w + 1] * a) * b
  }
  pieceAt(x: number, y: number): number {
    const i = Math.round((x - this.x0) / this.cell),
      j = Math.round((y - this.y0) / this.cell)
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.piece[j * this.w + i]
  }
}
export function boundsOf(p: P2[][]): [number, number, number, number] {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity
  for (const q of p)
    for (const [x, y] of q) {
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x)
      d = Math.max(d, y)
    }
  return [a, b, c, d]
}
