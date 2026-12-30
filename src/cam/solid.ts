import type { MapFile } from '../sim/mapformat.ts'
import { inPoly, polyDist } from '../sim/geom.ts'
/** What a camera must not be in and cannot look through: buildings as upright blocks, trees as upright drums. Sorted into cells so that a question costs little. */
export const treeSize = (kind: string, scale: number): { r: number; z0: number; z1: number } => ({
  r: (kind === 'slim' || kind === 'cone' ? 1.7 : 2.2) * scale,
  z0: 1.3 * scale,
  z1: (kind === 'cone' ? 9.5 : 6.2) * scale,
})
export class Solid {
  private cell = 16
  private grid = new Map<number, number[]>()
  readonly map: MapFile
  private box: Float64Array
  private tr: Float64Array
  constructor(m: MapFile) {
    this.map = m
    this.box = new Float64Array(m.buildings.length * 4)
    this.tr = new Float64Array(m.trees.length * 5)
    const put = (i: number, x0: number, y0: number, x1: number, y1: number): void => {
      for (let a = Math.floor(x0 / this.cell); a <= Math.floor(x1 / this.cell); a++)
        for (let b = Math.floor(y0 / this.cell); b <= Math.floor(y1 / this.cell); b++) {
          const k = a * 4096 + b,
            l = this.grid.get(k)
          if (l) l.push(i)
          else this.grid.set(k, [i])
        }
    }
    m.buildings.forEach((b, i) => {
      let a = 1e9,
        c = 1e9,
        d = -1e9,
        e = -1e9
      for (const p of b.outline) {
        a = Math.min(a, p[0])
        c = Math.min(c, p[1])
        d = Math.max(d, p[0])
        e = Math.max(e, p[1])
      }
      this.box.set([a, c, d, e], i * 4)
      put(i, a - 1.5, c - 1.5, d + 1.5, e + 1.5)
    })
    m.trees.forEach((t, i) => {
      const q = treeSize(t.kind, t.scale)
      this.tr.set([t.at[0], t.at[1], q.r, q.z0, q.z1], i * 5)
      put(-1 - i, t.at[0] - q.r - 1, t.at[1] - q.r - 1, t.at[0] + q.r + 1, t.at[1] + q.r + 1)
    })
  }
  /** What stands within `gap` (up to 1 m) of this point: name, or '' */
  at(x: number, y: number, z: number, gap = 0): string {
    const l = this.grid.get(Math.floor(x / this.cell) * 4096 + Math.floor(y / this.cell))
    if (z < 0.05) return 'ground'
    if (!l) return ''
    for (const i of l) {
      if (i >= 0) {
        const b = this.map.buildings[i]
        if (b.body) {
          for (const q of b.body)
            if (
              z < q.top + gap &&
              Math.abs(x - q.at[0]) < q.size[0] / 2 + gap &&
              Math.abs(y - q.at[1]) < q.size[1] / 2 + gap
            )
              return b.id
          continue
        }
        if (
          z < (b.state === 'free' ? 3.5 : (b.low ?? b.height)) + gap &&
          x > this.box[i * 4] - gap &&
          y > this.box[i * 4 + 1] - gap &&
          x < this.box[i * 4 + 2] + gap &&
          y < this.box[i * 4 + 3] + gap &&
          (inPoly(b.outline, x, y) || (gap > 0 && polyDist(b.outline, x, y) < gap))
        )
          return b.id
      } else {
        const o = (-1 - i) * 5,
          T = this.tr,
          dx = x - T[o],
          dy = y - T[o + 1],
          r = T[o + 2] + gap
        if (z > T[o + 3] - gap && z < T[o + 4] + gap && dx * dx + dy * dy < r * r) return `tree ${-1 - i}`
      }
    }
    return ''
  }
  /** Can one see from a to b? */
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, by - ay, bz - az) / 0.8)
    for (let i = 1; i < n; i++) {
      const t = i / n
      if (this.at(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t)) return false
    }
    return true
  }
}
