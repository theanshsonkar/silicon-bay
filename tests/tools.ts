import { World } from '../src/sim/world.ts'
import { boxesTouch, inPoly } from '../src/sim/geom.ts'
import { LOOP } from '../src/sim/net.ts'
/** Watches a running city and writes down everything that must never happen. */
export class Judge {
  /** The egg of a finished model stands inside its own plot. On the straight line from there to the nearest pavement, and only there, a founder may cross the forecourt. */
  private fromEgg(x: number, y: number): boolean {
    for (const b of this.w.net.map.buildings)
      for (const p of b.eggs?.spots ?? []) {
        const [w, s] = this.w.people.nearest(p[0], p[1]),
          l = this.w.net.walks[w].line,
          k = Math.min(l.n - 1, Math.round(s / l.step)),
          u = l.x[k] - p[0],
          v = l.y[k] - p[1],
          t = Math.max(0, Math.min(1, ((x - p[0]) * u + (y - p[1]) * v) / (u * u + v * v)))
        if (Math.hypot(p[0] + u * t - x, p[1] + v * t - y) < 1.5) return true
      }
    return false
  }
  carsTouch: string[] = []
  peopleHit: string[] = []
  offRoad: string[] = []
  peopleOff: string[] = []
  onRoadPeople = 0
  overhang = 9
  longest = 0
  longestWho = ''
  jumps: string[] = []
  still: Float64Array
  w: World
  private lx = 0
  private ly = 0
  private lf = 1
  constructor(w: World) {
    this.w = w
    w.all = true
    this.still = new Float64Array(w.traffic.n)
    this.lx = w.cab.x
    this.ly = w.cab.y
  }
  /** every step */
  step(): void {
    const T = this.w.traffic,
      C = this.w.cab
    for (let c = 1; c < T.n; c++) {
      this.still[c] = T.v[c] < 0.1 ? this.still[c] + 1 / 30 : 0
      if (this.still[c] > this.longest) {
        this.longest = this.still[c]
        this.longestWho = `car ${c} at ${T.X[c].toFixed(0)},${T.Y[c].toFixed(0)}, ${this.w.time.toFixed(0)} s`
      }
    }
    const d = Math.hypot(C.x - this.lx, C.y - this.ly)
    if (d > Math.max(0.5, Math.abs(C.speed) / 30 + 0.06) && this.lf > 0 && C.fade > 0)
      this.jumps.push(`${this.w.time.toFixed(1)} s: ${d.toFixed(2)} m`)
    this.lx = C.x
    this.ly = C.y
    this.lf = C.fade
  }
  /** now and then */
  look(): void {
    const { traffic: T, people: P, net: N, time } = this.w,
      F = N.field,
      t = time.toFixed(1)
    for (let a = 0; a < T.n; a++) {
      if (T.mode[a] === 2) continue
      for (let b = 0; b < a; b++)
        if (
          T.mode[b] !== 2 &&
          boxesTouch(T.X[a], T.Y[a], T.H[a], T.half[a], T.wide[a], T.X[b], T.Y[b], T.H[b], T.half[b], T.wide[b])
        )
          this.carsTouch.push(`${t} s: ${b} and ${a} at ${T.X[a].toFixed(0)},${T.Y[a].toFixed(0)}`)
      const c = Math.cos(T.H[a]),
        s = Math.sin(T.H[a])
      for (let k = 0; k < P.count; k++) {
        const dx = P.X[k] - T.X[a],
          dy = P.Y[k] - T.Y[a]
        if (
          dx * dx + dy * dy < 20 &&
          Math.abs(dx * c + dy * s) < T.half[a] + 0.2 &&
          Math.abs(-dx * s + dy * c) < T.wide[a] + 0.2
        )
          this.peopleHit.push(`${t} s: car ${a}, person ${k}`)
      }
      if (T.mode[a] === 3) continue // on the ground of a charging place; its own test looks at that
      if ((T.mode[a] === 0 && N.kind[T.path[a * 12 + 1]] === LOOP) || !inPoly(N.map.area, T.X[a], T.Y[a])) continue // the hidden turning places outside the picture
      const mx = T.half[a],
        my = T.wide[a]
      let m = 9
      for (let q = 0; q < 4; q++) {
        const u = q & 1 ? mx : -mx,
          v = q & 2 ? my : -my
        m = Math.min(m, F.at(T.X[a] + u * c - v * s, T.Y[a] + u * s + v * c))
      }
      this.overhang = Math.min(this.overhang, m)
      if (m < -0.05)
        this.offRoad.push(`${t} s: car ${a} ${m.toFixed(2)} m at ${T.X[a].toFixed(0)},${T.Y[a].toFixed(0)}`)
    }
    for (let k = 0; k < P.count; k++) {
      const g = P.group[k],
        d = F.at(P.X[k], P.Y[k])
      if (d > -0.1) {
        const near =
          g >= 0 &&
          N.zebras.some(
            z =>
              Math.hypot(z.line.x[z.line.n >> 1] - P.X[k], z.line.y[z.line.n >> 1] - P.Y[k]) < z.line.len / 2 + 2.2 &&
              Math.min(
                ...Array.from({ length: z.line.n }, (_, i) => Math.hypot(z.line.x[i] - P.X[k], z.line.y[i] - P.Y[k])),
              ) < 2.4,
          )
        if (near) this.onRoadPeople++
        else this.peopleOff.push(`${t} s: person ${k} on the road at ${P.X[k].toFixed(1)},${P.Y[k].toFixed(1)}`)
      } else if (g >= 0 && d < -3.3 && inPoly(N.map.area, P.X[k], P.Y[k]) && !this.fromEgg(P.X[k], P.Y[k]))
        this.peopleOff.push(`${t} s: person ${k} ${d.toFixed(1)} beside the pavement`)
    }
  }
}
export function run(w: World, seconds: number, j: Judge, every = 15, each?: (i: number) => void): void {
  const n = Math.round(seconds * 30)
  for (let i = 0; i < n; i++) {
    each?.(i)
    w.step()
    j.step()
    if (i % every === 0) j.look()
  }
}
