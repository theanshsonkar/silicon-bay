import type { BuildingDef, Puff } from '../sim/mapformat.ts'
import { centroid } from '../sim/geom.ts'

/** Chimneys that give out small bubbles and icons. What a chimney gives out stands in the data of its building.
 *  Nothing is stored per puff: where every puff is follows from the time alone, so any moment can be shown (stills, film) and no memory is used. */
export const LIFE = 7,
  RISE = 11,
  LIVE = 4
const BURST = 5
export interface Vent {
  building: string
  x: number
  y: number
  z: number
  every: number
  phase: number
  labels: number[]
  poke: number
}
export class Chimneys {
  readonly vents: Vent[] = []
  /** every different content once: the picture side draws each of them one time */ readonly labels: Puff[] = []
  readonly max: number
  count = 0
  readonly X: Float32Array
  readonly Y: Float32Array
  readonly Z: Float32Array
  readonly size: Float32Array
  readonly alpha: Float32Array
  readonly label: Uint16Array
  readonly vent: Uint16Array
  constructor(b: BuildingDef[]) {
    const known = new Map<string, number>()
    for (const q of b)
      if (q.chimney?.puffs.length) {
        const m = centroid(q.outline),
          at = q.chimney.at ?? [m[0], m[1], q.height + 1.2],
          n = this.vents.length
        this.vents.push({
          building: q.id,
          x: at[0],
          y: at[1],
          z: at[2],
          every: Math.max(LIFE / LIVE, q.chimney.every ?? 3.2),
          phase: (n * 0.618034) % 1,
          poke: -99,
          labels: q.chimney.puffs.map(p => {
            const k = JSON.stringify(p)
            let i = known.get(k)
            if (i === undefined) {
              i = this.labels.length
              this.labels.push(p)
              known.set(k, i)
            }
            return i
          }),
        })
      }
    const n = (this.max = this.vents.length * (LIVE + BURST))
    this.X = new Float32Array(n)
    this.Y = new Float32Array(n)
    this.Z = new Float32Array(n)
    this.size = new Float32Array(n)
    this.alpha = new Float32Array(n)
    this.label = new Uint16Array(n)
    this.vent = new Uint16Array(n)
  }
  /** A click or a horn: a small burst. */
  poke(building: string, t: number): boolean {
    const v = this.vents.find(q => q.building === building)
    if (!v || t - v.poke < 1.5) return false
    v.poke = t
    return true
  }
  /** Fills the arrays for this moment. sees: only vents the camera can show (undefined = all). */
  at(t: number, sees?: (v: Vent) => boolean): void {
    let n = 0
    for (let i = 0; i < this.vents.length; i++) {
      const v = this.vents[i]
      if (sees && !sees(v)) continue
      const first = Math.floor(t / v.every - v.phase)
      for (let k = 0; k < LIVE; k++) {
        const j = first - k,
          age = t - (j + v.phase) * v.every
        if (j >= 0 && age < LIFE) n = this.put(n, i, v, age, v.labels[j % v.labels.length], j)
      }
      const p = t - v.poke
      if (p >= 0 && p < LIFE)
        for (let k = 0; k < BURST; k++) {
          const age = p - k * 0.16
          if (age > 0) n = this.put(n, i, v, age, v.labels[(k * 2 + 1) % v.labels.length], k * 5 + 3)
        }
    }
    this.count = n
  }
  private put(n: number, i: number, v: Vent, age: number, label: number, j: number): number {
    const u = age / LIFE,
      side = (((j * 0.618034) % 1) - 0.5) * 5,
      grow = Math.min(1, age / 0.55),
      pop = 1 + 2.2 * (grow - 1) ** 3 + 1.2 * (grow - 1) ** 2 // a little too big at first, then right
    this.X[n] = v.x + side * u * 0.7 + Math.sin(age * 1.1 + j) * 0.35 * u
    this.Y[n] = v.y + side * u * 0.7 + Math.cos(age * 0.9 + j) * 0.25 * u
    this.Z[n] = v.z + 0.8 + RISE * (1 - (1 - u) * (1 - u * 0.35))
    this.size[n] = Math.max(0, pop) * (0.8 + 0.2 * u)
    this.alpha[n] = Math.min(1, age * 4) * (u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1)
    this.label[n] = label
    this.vent[n] = i
    return n + 1
  }
}
