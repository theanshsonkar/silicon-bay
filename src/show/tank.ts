import type { BuildingDef, P2 } from '../sim/mapformat.ts'
import { centroid, clamp } from '../sim/geom.ts'
import { LIFE, LIVE, type Chimneys, type Vent } from './chimneys.ts'

/** A water tower that empties with every question. Everything follows from the time alone: the same moment always looks the same.
 *  The level sinks slowly, and faster for two seconds whenever a question bubble rises from the chimney of the building; then a truck comes and fills it up again. */
export const DRINK = 2,
  LOW = 0.14,
  FILL = 7,
  COME = 6
const soft = (u: number): number => {
  const k = clamp(u, 0, 1)
  return k * k * (3 - 2 * k)
}
export class Tank {
  readonly building: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly way: P2[]
  private v: Vent
  private asks: boolean[]
  private many: number
  private first: number
  /** seconds from full to full */ readonly round: number
  private dry: number
  private sip: number
  private long = 0
  /** set by at(): level 0 to 1, how fast it is drunk 0 to 1, truck: way 0 to 1, place, direction, seen 0 to 1; hose 0 to 1 */ level = 1
  drinking = 0
  truck = 0
  tx = 0
  ty = 0
  th = 0
  seen = 0
  hose = 0
  constructor(b: BuildingDef, c: Chimneys) {
    const d = b.tank ?? {},
      m = centroid(b.outline)
    this.building = b.id
    this.v = c.vents.find(v => v.building === b.id) ?? {
      building: b.id,
      x: 0,
      y: 0,
      z: 0,
      every: Math.max(LIFE / LIVE, 3.2),
      phase: 0,
      labels: [],
      poke: -99,
    }
    let X = -1e9,
      Y = 1e9
    for (const p of b.outline) {
      X = Math.max(X, p[0])
      Y = Math.min(Y, p[1])
    }
    this.x = d.at?.[0] ?? X - 6
    this.y = d.at?.[1] ?? Y + 7
    this.z = d.at?.[2] ?? 0
    this.way = d.truck ?? [
      [this.x, m[1] + 6],
      [this.x, this.y + 5.4],
    ]
    this.asks = this.v.labels.map(l => {
      const p = c.labels[l]
      return 'text' in p && /[a-z]/i.test(p.text)
    })
    const n = Math.max(1, this.asks.length),
      dry = d.seconds ?? 75
    this.many = Math.max(1, Math.round(dry / this.v.every / n)) * n
    this.dry = this.many * this.v.every
    this.round = this.dry + FILL
    let sips = 0
    for (let k = 0; k < this.many; k++) if (this.asks[k % n]) sips++
    this.sip = sips ? ((1 - LOW) * 0.9) / sips : 0
    this.first = this.v.phase * this.v.every
    for (let i = 1; i < this.way.length; i++)
      this.long += Math.hypot(this.way[i][0] - this.way[i - 1][0], this.way[i][1] - this.way[i - 1][1])
  }
  /** The bubbles go on while the truck fills, so a round holds whole bubbles: the filling lies over the last ones. */
  at(t: number): this {
    const v = this.v,
      n = Math.max(1, this.asks.length),
      R = Math.ceil(this.round / (v.every * n)) * v.every * n,
      u = (((t - this.first) % R) + R) % R,
      thirsty = Math.min(u, R - FILL),
      slow = ((1 - LOW) * 0.1) / (R - FILL)
    let used = slow * thirsty
    this.drinking = 0
    const all = this.count(R)
    for (let k = 0; k * v.every < thirsty; k++)
      if (this.asks[k % n]) {
        const a = (thirsty - k * v.every) / DRINK
        used += ((this.sip * this.many) / all) * clamp(a, 0, 1)
        if (a > 0 && a < 1 && u < R - FILL) this.drinking = 1
      }
    const f = soft((u - (R - FILL)) / (FILL - 0.8))
    this.level = 1 - used + used * f
    this.hose = clamp((u - (R - FILL - 0.6)) * 2, 0, 1) * clamp((R - 0.1 - u) * 2, 0, 1)
    const come = soft((u - (R - FILL - COME - 0.8)) / COME),
      go = u < COME + 1 && t > this.first + R ? 1 - soft((u - 0.4) / COME) : 0
    this.truck = Math.max(come, go)
    this.seen = clamp(this.truck * 12, 0, 1)
    let s = this.truck * this.long,
      i = 1
    while (i < this.way.length - 1) {
      const l = Math.hypot(this.way[i][0] - this.way[i - 1][0], this.way[i][1] - this.way[i - 1][1])
      if (s <= l) break
      s -= l
      i++
    }
    const a = this.way[i - 1],
      b = this.way[i],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    this.tx = a[0] + ((b[0] - a[0]) * s) / l
    this.ty = a[1] + ((b[1] - a[1]) * s) / l
    this.th = Math.atan2(b[1] - a[1], b[0] - a[0])
    return this
  }
  private count(R: number): number {
    return Math.max(1, Math.round((R - FILL) / this.v.every))
  }
}
