import type { BuildingDef, MapFile } from './mapformat.ts'
import type { People } from './people.ts'
import { centroid } from './geom.ts'
import { Rng } from './rng.ts'
/** seconds: wobbling, lid opening, staying open, closing */
export const EGG = { wobble: 2.2, open: 0.45, stay: 3, close: 0.8 }
const OUT = EGG.wobble + EGG.open * 0.7,
  ALL = EGG.wobble + EGG.open + EGG.stay + EGG.close
/** Eggs beside the pavement in front of a house. Now and then one wobbles, opens, and one or two of the city's people run out of it towards another district. */
export class Eggs {
  readonly building: string
  readonly count: number
  /** x, y of every egg and the direction it opens to */ readonly at: Float64Array
  /** which egg is busy, -1 = none, and since when */ which = -1
  since = -1e9
  private next: number
  private every: number
  private rng: Rng
  private people: People
  private groups: number[]
  private sent = true
  private no = 0
  private tx: number
  private ty: number
  constructor(b: BuildingDef, map: MapFile, P: People, seed: number) {
    const e = b.eggs!,
      c = centroid(b.outline),
      n = (this.count = e.spots?.length ?? e.count ?? 3),
      [w, s] = P.nearest(...(e.at ?? c))
    this.building = b.id
    this.people = P
    this.every = e.every ?? 35
    this.rng = new Rng(seed)
    this.next = 6 + this.rng.next() * 10
    this.groups = P.keep(2)
    this.at = new Float64Array(n * 3)
    if (e.spots) e.spots.forEach((p, i) => this.at.set([p[0], p[1], 0], i * 3))
    else if (w >= 0) {
      // side by side at the inner edge of the pavement, where the fewest trees stand in the way
      const l = P.net.walks[w].line,
        spot = (at: number, out: number, i: number): [number, number, number] => {
          const k = Math.min(l.n - 2, Math.max(1, Math.round((at + (i - (n - 1) / 2) * 2.2) / l.step))),
            hx = l.x[k + 1] - l.x[k - 1],
            hy = l.y[k + 1] - l.y[k - 1],
            h = Math.hypot(hx, hy) || 1
          let a = -hy / h,
            d = hx / h
          if (a * (c[0] - l.x[k]) + d * (c[1] - l.y[k]) < 0) {
            a = -a
            d = -d
          }
          return [l.x[k] + a * out, l.y[k] + d * out, Math.atan2(-d, -a)]
        }
      let best = 1e9,
        bs = s,
        bo = 2.7
      for (let q = -16; q <= 16; q += 1)
        for (const o of [2.7, 3.6]) {
          if (s + q < 5 || s + q > l.len - 5) continue
          let bad = Math.abs(q) * 0.03 + o * 0.1
          for (let i = 0; i < n; i++) {
            const [x, y] = spot(s + q, o, i)
            for (const t of map.trees) {
              const d = Math.hypot(t.at[0] - x, t.at[1] - y)
              if (d < 3.2) bad += 3.2 - d
            }
          }
          if (bad < best) {
            best = bad
            bs = s + q
            bo = o
          }
        }
      for (let i = 0; i < n; i++) this.at.set(spot(bs, bo, i), i * 3)
    }
    let x = 0,
      y = 0,
      m = 0
    for (const o of map.buildings)
      if (o.district === e.to && o.id !== b.id) {
        const q = centroid(o.outline)
        x += q[0]
        y += q[1]
        m++
      }
    this.tx = m ? x / m : 0
    this.ty = m ? y / m : 0
  }
  poke(t: number): boolean {
    if (t - this.since < ALL) return false
    this.next = t
    return true
  }
  step(t: number): void {
    if (t >= this.next && t - this.since > ALL) {
      this.which = this.no++ % this.count
      this.since = t
      this.sent = false
      this.next = t + this.every * (0.7 + 0.6 * this.rng.next())
    }
    if (!this.sent && t - this.since > OUT) {
      const o = this.which * 3
      if (t - this.since > OUT + EGG.stay * 0.8) this.sent = true
      else
        for (const g of this.groups)
          if (this.people.release(g, this.at[o], this.at[o + 1], this.tx, this.ty, 3.1, 150)) {
            this.sent = true
            break
          }
    }
  }
  /** Pose of egg i: out = lean in radians, lid 0 shut to 1 open */
  pose(i: number, t: number, out: Float64Array): void {
    const a = i === this.which ? t - this.since : -1
    out[0] = out[1] = 0
    if (a < 0 || a > ALL) return
    if (a < EGG.wobble) out[0] = Math.sin(a * a * 7) * 0.16 * Math.min(1, a) * Math.min(1, (EGG.wobble - a) * 5)
    const o = Math.min(1, Math.max(0, (a - EGG.wobble) / EGG.open)),
      c = Math.min(1, Math.max(0, (a - ALL + EGG.close) / EGG.close)),
      q = o - 1
    out[1] = (o <= 0 ? 0 : 1 + 2.6 * q * q * q + 1.6 * q * q) * (1 - c * c * (3 - 2 * c))
  }
}
