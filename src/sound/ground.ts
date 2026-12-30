import type { MapFile } from '../sim/mapformat.ts'
/** What nature sounds like at a place: read from the map once, as a coarse grid. trees: how much stands round about, street: how close a road is, dry: out where the city ends. All 0 to 1. */
const CELL = 16,
  OUT = 160
export class Ground {
  trees = 0
  street = 0
  dry = 0
  private x0: number
  private y0: number
  private w: number
  private h: number
  private g: Float32Array
  constructor(m: MapFile) {
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9
    for (const r of m.roads)
      for (const p of r.points) {
        a = Math.min(a, p[0])
        b = Math.min(b, p[1])
        c = Math.max(c, p[0])
        d = Math.max(d, p[1])
      }
    this.x0 = a - OUT
    this.y0 = b - OUT
    const w = (this.w = Math.ceil((c - a + 2 * OUT) / CELL) + 2),
      h = (this.h = Math.ceil((d - b + 2 * OUT) / CELL) + 2),
      g = (this.g = new Float32Array(w * h * 3))
    const near = (x: number, y: number, r: number, k: number, f: (d: number) => number, add: boolean): void => {
      for (
        let i = Math.max(0, Math.floor((x - r - this.x0) / CELL));
        i <= Math.min(w - 1, (x + r - this.x0) / CELL);
        i++
      )
        for (
          let j = Math.max(0, Math.floor((y - r - this.y0) / CELL));
          j <= Math.min(h - 1, (y + r - this.y0) / CELL);
          j++
        ) {
          const q = Math.hypot(this.x0 + i * CELL - x, this.y0 + j * CELL - y)
          if (q > r) continue
          const o = (j * w + i) * 3 + k
          g[o] = add ? Math.min(1, g[o] + f(q)) : Math.max(g[o], f(q))
        }
    }
    for (const t of m.trees) near(t.at[0], t.at[1], 45, 0, q => 0.11 * (1 - q / 45), true)
    for (const r of m.roads)
      for (let i = 1; i < r.points.length; i++) {
        const p = r.points[i - 1],
          q = r.points[i],
          n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 12))
        for (let k = 0; k < n; k++)
          near(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, 60, 1, v => (1 - v / 60) ** 1.5, false)
      }
    /* here first how built up it is */ for (const o of m.buildings)
      if (o.kind !== 'title') near(o.outline[0][0], o.outline[0][1], 130, 2, q => Math.min(1, 2 * (1 - q / 130)), false)
    for (let i = 2; i < g.length; i += 3) g[i] = 1 - g[i]
  }
  at(x: number, y: number): this {
    const u = Math.max(0, Math.min(this.w - 1.001, (x - this.x0) / CELL)),
      v = Math.max(0, Math.min(this.h - 1.001, (y - this.y0) / CELL)),
      i = u | 0,
      j = v | 0,
      p = u - i,
      q = v - j,
      g = this.g,
      o = (j * this.w + i) * 3,
      n = this.w * 3,
      f = (k: number): number =>
        (g[o + k] * (1 - p) + g[o + 3 + k] * p) * (1 - q) + (g[o + n + k] * (1 - p) + g[o + n + 3 + k] * p) * q
    this.trees = f(0)
    this.street = f(1)
    this.dry = f(2)
    return this
  }
}
