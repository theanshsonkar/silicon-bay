import type { BuildingDef, MapFile } from '../sim/mapformat.ts'
import { centroid, clamp, inPoly } from '../sim/geom.ts'

/** Small birds that leave a hatch now and then, fly a wide curve over river and title, partly sit down for a while, and go beyond the edge.
 *  Where a bird is follows from flight number, bird number and time alone. */
export const MOST = 40,
  FLIGHTS = 4
const LIFE = 48,
  OUT = 18,
  T1 = 1.6,
  T2 = 7,
  T3 = 12,
  SIT = 15.5
const noise = (a: number, b: number): number => {
  let h = Math.imul(a + 7, 374761393) ^ Math.imul(b + 3, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export class Flock {
  readonly building: string
  readonly every: number
  readonly least: number
  readonly most: number
  readonly hatch: [number, number, number]
  private river: [number, number]
  private title: [number, number]
  private edge: [number, number][]
  readonly perch: [number, number, number][] = []
  /** start and number of every flight in the air; -1e9 = none */ private born = new Float64Array(FLIGHTS).fill(-1e9)
  private no = new Int32Array(FLIGHTS)
  private many = new Int32Array(FLIGHTS)
  private slot = 0
  made = 0
  private next = 6
  private poked = -99
  private scared = -1e9
  /** for the picture: x, y, z, heading; flap phase, how hard it flaps (0 = sits), size */ readonly at =
    new Float32Array(MOST * 4)
  readonly look = new Float32Array(MOST * 3)
  count = 0
  constructor(b: BuildingDef, m: MapFile) {
    const c = centroid(b.outline),
      f = b.flock!,
      title = m.buildings.filter(q => q.kind === 'title').map(q => centroid(q.outline)),
      mean = (p: [number, number][]): [number, number] => [
        p.reduce((s, q) => s + q[0], 0) / p.length,
        p.reduce((s, q) => s + q[1], 0) / p.length,
      ]
    this.building = b.id
    this.every = f.every ?? 26
    this.least = f.count?.[0] ?? 8
    this.most = Math.min(15, f.count?.[1] ?? 15)
    this.hatch = f.hatch ?? [c[0], c[1], b.height + 1]
    const A = mean(m.area),
      T = (this.title = title.length ? mean(title) : A)
    this.river = [(c[0] + T[0]) / 2, (c[1] + T[1]) / 2]
    const M = this.river
    let bd = 1e9
    for (let x = -150; x <= 150; x += 10)
      for (let y = -150; y <= 150; y += 10) {
        const X = M[0] + x,
          Y = M[1] + y,
          d = Math.hypot(x, y) + (Math.hypot(X - T[0], Y - T[1]) < 55 ? 60 : 0)
        if (d < bd && m.water.some(w => inPoly(w, X, Y))) {
          bd = d
          this.river = [X, Y]
        }
      }
    this.edge = m.area.map((p, i) => {
      const q = m.area[(i + 1) % m.area.length],
        x = (p[0] + q[0]) / 2,
        y = (p[1] + q[1]) / 2
      return [A[0] + (x - A[0]) * 1.3, A[1] + (y - A[1]) * 1.3]
    })
    // roofs near the title to sit on, on their edge
    const near = m.buildings.filter(
      q =>
        q.kind === 'title' || (q.kind === 'filler' && Math.hypot(q.outline[0][0] - T[0], q.outline[0][1] - T[1]) < 130),
    )
    for (let i = 0; i < 24 && near.length; i++) {
      const q = near[(i * 7) % near.length],
        k = Math.floor(noise(i, 9) * q.outline.length),
        o = q.outline[k],
        z = centroid(q.outline)
      this.perch.push([o[0] + (z[0] - o[0]) * 0.06, o[1] + (z[1] - o[1]) * 0.06, q.low ?? q.height])
    }
  }
  private fly(t: number): void {
    this.born[this.slot] = t
    this.no[this.slot] = ++this.made
    this.many[this.slot] = this.least + Math.floor(noise(this.made, 1) * (this.most - this.least + 1))
    this.slot = (this.slot + 1) % FLIGHTS
  }
  /** seconds since the last birds came out */ sinceOut(t: number): number {
    let a = 1e9
    for (let i = 0; i < FLIGHTS; i++) if (t >= this.born[i]) a = Math.min(a, t - this.born[i])
    return a
  }
  /** A click on the building. */ poke(t: number): boolean {
    if (t - this.poked < 2.5) return false
    this.poked = t
    this.fly(t)
    return true
  }
  /** The rocket starts: everybody up. */ scare(t: number): void {
    this.scared = t
  }
  step(t: number): void {
    if (t >= this.next) {
      this.fly(t)
      this.next = t + this.every * (0.85 + 0.3 * noise(this.made, 2))
    }
  }
  private o = new Float64Array(5)
  private e = new Float64Array(5)
  update(t: number): void {
    let n = 0
    for (let f = 0; f < FLIGHTS; f++) {
      const a = t - this.born[f]
      if (a < 0 || a > LIFE) continue
      for (let i = 0; i < this.many[f] && n < MOST; i++)
        if (this.bird(f, i, t, this.o)) {
          this.bird(f, i, t + 0.05, this.e)
          const sits = this.o[4] === 0,
            vx = this.e[0] - this.o[0],
            vy = this.e[1] - this.o[1],
            vz = this.e[2] - this.o[2]
          this.at[n * 4] = this.o[0]
          this.at[n * 4 + 1] = this.o[1]
          this.at[n * 4 + 2] = this.o[2]
          this.at[n * 4 + 3] = sits ? noise(i, f) * 6 + (Math.floor(t * 0.7 + i) % 3) : Math.atan2(vy, vx)
          this.look[n * 3] = t * (10 + noise(i, 4) * 3) + i * 2
          this.look[n * 3 + 1] = sits ? 0 : clamp(0.45 + vz * 2.2, 0.15, 1)
          this.look[n * 3 + 2] = this.o[3]
          n++
        }
    }
    this.count = n
  }
  /** x, y, z, size, flying (0 = sits). false = not there (yet, or any more) */
  bird(f: number, i: number, t: number, o: Float64Array): boolean {
    const no = this.no[f],
      late = i * 0.16 + noise(i, no) * 0.25,
      a = t - this.born[f] - late
    if (a <= 0) return false
    const j = (k: number): number => noise(i * 13 + k, no) - 0.5,
      H = this.hatch,
      sits = this.perch.length > 0 && noise(i, no + 50) < 0.4,
      X = this.edge[no % this.edge.length],
      P = this.perch[(i * 5 + no * 3) % Math.max(1, this.perch.length)]
    const from = sits ? SIT : T3,
      scare = this.scared - this.born[f] - late + noise(i, 8) * 0.5
    let away = sits ? SIT + 7 + noise(i, 5) * 6 : T3
    if (sits && scare > 0 && scare < away) away = Math.max(from, scare)
    const end = away + OUT
    if (a > end) return false
    o[3] = Math.min(1, a * 2.5) * Math.min(1, (end - a) / 2)
    o[4] = 1
    if (sits && a >= from && a <= away) {
      o[0] = P[0]
      o[1] = P[1]
      o[2] = P[2]
      o[4] = 0
      return true
    }
    // the places of its way, with the time it is there; every bird keeps its own distance to the others
    const Rx = this.river[0] + j(1) * 18,
      Ry = this.river[1] + j(2) * 18,
      Rz = 40 + j(3) * 9,
      Tx = this.title[0] + j(4) * 24,
      Ty = this.title[1] + j(5) * 24,
      Tz = 44 + j(6) * 9,
      Ex = X[0] + j(7) * 50,
      Ey = X[1] + j(8) * 50,
      Ez = 62 + j(9) * 14,
      d = Math.hypot(this.river[0] - H[0], this.river[1] - H[1]) || 1,
      Ux = H[0] + ((this.river[0] - H[0]) / d) * 9 + j(1) * 5,
      Uy = H[1] + ((this.river[1] - H[1]) / d) * 9 + j(2) * 5,
      Uz = H[2] + 14 + j(3) * 4
    let p: [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ]
    // start and end of the present piece with speeds: x, y, z, vx, vy, vz twice, then the two times
    const v1x = (Rx - H[0]) / T2,
      v1y = (Ry - H[1]) / T2,
      v1z = (Rz - H[2]) / T2,
      v2x = (Tx - Ux) / (T3 - T1),
      v2y = (Ty - Uy) / (T3 - T1),
      endT = sits ? SIT : T3 + OUT,
      Lx = sits ? P[0] : Ex,
      Ly = sits ? P[1] : Ey,
      v3x = (Lx - Rx) / (endT - T2),
      v3y = (Ly - Ry) / (endT - T2)
    if (a < T1) p = [H[0], H[1], H[2], 0, 0, 5, Ux, Uy, Uz, v1x, v1y, v1z + 2, 0, T1]
    else if (a < T2) p = [Ux, Uy, Uz, v1x, v1y, v1z + 2, Rx, Ry, Rz, v2x, v2y, 0, T1, T2]
    else if (a < T3) p = [Rx, Ry, Rz, v2x, v2y, 0, Tx, Ty, Tz, v3x, v3y, 0, T2, T3]
    else if (!sits) p = [Tx, Ty, Tz, v3x, v3y, 0, Ex, Ey, Ez, v3x, v3y, 1, T3, T3 + OUT]
    else if (a < SIT) p = [Tx, Ty, Tz, v3x, v3y, 0, P[0], P[1], P[2], 0, 0, -3.5, T3, SIT]
    else p = [P[0], P[1], P[2], 0, 0, 7, Ex, Ey, Ez, (Ex - P[0]) / 14, (Ey - P[1]) / 14, 1, away, end]
    const h = p[13] - p[12],
      u = (a - p[12]) / h,
      w = 1 - u,
      A = (1 + 2 * u) * w * w,
      B = u * u * (3 - 2 * u),
      C = h * u * w * w,
      D = -h * u * u * w
    for (let k = 0; k < 3; k++) o[k] = p[k] * A + p[k + 6] * B + p[k + 3] * C + p[k + 9] * D
    return true
  }
}
