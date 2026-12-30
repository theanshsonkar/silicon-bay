import type { BuildingDef, P2 } from '../sim/mapformat.ts'
import { centroid } from '../sim/geom.ts'
/** A pixel dinosaur that runs on a roof while cacti come along the track. All from time: every BEAT seconds one cactus arrives; once in ROUND cacti it stops in front of one, stands with a sign, then jumps and runs on. */
export const BEAT = 2.4,
  ROUND = 15,
  MISS = 11,
  STOP = 1.5,
  AIR = 0.6,
  HIGH = 3.6,
  CACTI = 3,
  CYCLE = BEAT * ROUND + STOP
const HALT = MISS * BEAT - AIR
export class Dino {
  readonly building: string
  /** middle of the track, direction the dinosaur looks, height of the roof, length of the track */ readonly x: number
  readonly y: number
  readonly h: number
  readonly z: number
  readonly long: number
  /** along the track from the dinosaur, and size 0 to 1 */ readonly cactus = new Float64Array(CACTI * 2)
  /** feet above the track */ up = 0
  /** 0 or 1: which leg is down; 2 = both */ leg = 0
  /** stands still, sign is up */ over = false
  private hop = -1e9
  constructor(b: BuildingDef) {
    this.building = b.id
    const d = b.dino!,
      c = centroid(b.outline)
    let A = d.from,
      Z = d.to
    if (!A || !Z) {
      let l = 0,
        h = 0
      b.outline.forEach((p, i) => {
        const q = b.outline[(i + 1) % b.outline.length],
          n = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (n > l) {
          l = n
          h = Math.atan2(q[1] - p[1], q[0] - p[0])
        }
      })
      if (Math.cos(h) + Math.sin(h) < 0) h += Math.PI
      const r = l * 0.44,
        u = Math.cos(h),
        v = Math.sin(h)
      let e = 1e9
      for (const q of b.outline) e = Math.min(e, (q[0] - c[0]) * -v + (q[1] - c[1]) * u)
      const x = c[0] - v * (e + 3),
        y = c[1] + u * (e + 3)
      A = [x - u * r, y - v * r] as P2
      Z = [x + u * r, y + v * r] as P2
    }
    this.x = (A[0] + Z[0]) / 2
    this.y = (A[1] + Z[1]) / 2
    this.h = Math.atan2(Z[1] - A[1], Z[0] - A[0])
    this.long = Math.hypot(Z[0] - A[0], Z[1] - A[1])
    this.z = d.z ?? b.height + 0.5
  }
  /** A click: it jumps at once. */
  poke(t: number): boolean {
    this.at(t)
    if (this.over || this.up > 0) return false
    this.hop = t
    return true
  }
  at(t: number): void {
    const c = ((t % CYCLE) + CYCLE) % CYCLE
    this.over = c > HALT && c < HALT + STOP
    const run = c <= HALT ? c : this.over ? HALT : c - STOP,
      gap = this.long / CACTI
    for (let k = 0; k < CACTI; k++) {
      let x = (k - run / BEAT) % CACTI
      if (x < 0) x += CACTI
      if (x > CACTI / 2) x -= CACTI
      this.cactus[k * 2] = x * gap
      this.cactus[k * 2 + 1] = Math.min(1, Math.max(0, (this.long / 2 - Math.abs(x * gap)) / 2))
    }
    const near = run - Math.round(run / BEAT) * BEAT,
      arc = (q: number): number => (Math.abs(q) < AIR ? HIGH * (1 - (q * q) / (AIR * AIR)) : 0)
    this.up = this.over ? 0 : Math.max(arc(near), t - this.hop < AIR * 2 && t >= this.hop ? arc(t - this.hop - AIR) : 0)
    this.leg = this.up > 0 || this.over ? 2 : Math.floor(run * 7) % 2
  }
}
