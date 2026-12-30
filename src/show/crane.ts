import type { BuildingDef } from '../sim/mapformat.ts'
import { centroid, clamp } from '../sim/geom.ts'
const soft = (u: number): number => {
  const k = clamp(u, 0, 1)
  return k * k * k * (k * (k * 6 - 15) + 10)
}
/** A crane lowers a new sign almost into its place, thinks about it, and lifts it off again. Follows from the time alone. */
export class SignCrane {
  readonly building: string
  readonly x: number
  readonly y: number
  readonly high: number
  readonly text: string
  private every: number
  private phase: number
  /** set by at(): turn of the crane (radians, 0 = over the place), sign above its place (metres), sway (radians), letter 0 to 1 = askew, caret on or off */ turn = 0
  up = 0
  sway = 0
  letter = 0
  caret = true
  constructor(b: BuildingDef) {
    const c = centroid(b.outline)
    this.building = b.id
    this.x = c[0]
    this.y = c[1]
    this.high = b.height
    this.text = b.crane?.text ?? ''
    this.every = Math.max(30, b.crane?.every ?? 60)
    this.phase = this.every * 0.35
  }
  at(t: number): this {
    const u = (((t + this.phase) % this.every) + this.every) % this.every,
      inn = soft((u - 2) / 7),
      down = soft((u - 9.5) / 8),
      back = soft((u - 23) / 7),
      away = soft((u - 30.5) / 7)
    this.turn = 1.15 * (1 - inn + away)
    this.up = 7 * (1 - down + back) + 0.35
    const calm = Math.exp(-Math.max(0, u - 17.5) * 0.25) * (u > 9 ? 1 : soft(u / 9))
    this.sway =
      0.05 *
      Math.sin(u * 1.35) *
      (u < 23 ? Math.max(0.15, calm) : Math.max(0.15, soft((u - 23) / 5) * Math.exp(-Math.max(0, u - 38) * 0.2)))
    this.letter = soft((u - 15) / 1.5) * (1 - soft((u - 24) / 1.5))
    this.caret = t % 1.06 < 0.55
    return this
  }
}
