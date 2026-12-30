import type { VisitDef, VisitKey } from './mapformat.ts'
import { LANE, type Net } from './net.ts'
import type { People } from './people.ts'
import type { Traffic } from './traffic.ts'
import { along3, fov3 } from '../cam/keys.ts'
/** Room for the camera that gets out at a stop: before the cab arrives, walkers wait outside the piece of ground that lies close before the camera or between it and the name, and cars wait at the stop line before it; who is inside goes on. Everything is worked out from the way of the camera, so a new way needs no new numbers. */
export const NEAR = 6.5,
  MAN = 1.85,
  CAR = 1.7,
  /** cars are longer and lower: further off they still stand in the lower edge */ CARS = 10
interface Plan {
  walks: { w: number; a: number; b: number }[]
  /** lanes nobody drives into, and places in a lane where one waits */ shut: number[]
  lines: { lane: number; at: number }[]
  /** key time after which nothing on the ground is in the way any more */ until: number
  view: Shape[]
  /** a box round everything that could be in the way: x, y, x, y */ box: number[]
}
interface Shape {
  x: number
  y: number
  z: number
  /** direction, half the angle to the sides, slope of the lower edge */ dx: number
  dy: number
  side: number
  low: number
}
export class Room {
  readonly plans: Plan[] = []
  private net: Net
  private P: People
  private T: Traffic
  /** the plan that holds now, or -1 */ now = -1
  /** time of the camera at the visit that is on, -1 = it has not begun */ t = -1
  private end = 0
  constructor(net: Net, T: Traffic, P: People) {
    this.net = net
    this.T = T
    this.P = P
    for (const v of net.map.visits ?? [])
      this.plans.push(
        v.to ? { walks: [], shut: [], lines: [], until: -1, view: [], box: [1e9, 1e9, -1e9, -1e9] } : this.plan(v),
      )
    // small groups that would always stand there are not there
    for (let k = 0; k < P.count; k++)
      if (P.group[k] < 0 && this.plans.some(p => this.inWay(p, P.X[k], P.Y[k], MAN))) P.gone[k] = 2
  }
  private shapes(K: VisitKey[], tall: boolean, out: Shape[]): number {
    const e = [0, 0, 0],
      l = [0, 0, 0]
    let last = -1
    for (let t = 0; t <= K[K.length - 1].t; t += 0.2) {
      const k = along3(K, t, e, l)
      if (e[2] > NEAR + 2) continue
      const tan = Math.tan(fov3(K, k, t, 2 * Math.atan(tall ? 0.7333 : 0.4219)) / 2),
        h = Math.hypot(l[0] - e[0], l[1] - e[1])
      last = t
      out.push({
        x: e[0],
        y: e[1],
        z: e[2],
        dx: (l[0] - e[0]) / h,
        dy: (l[1] - e[1]) / h,
        side: Math.atan(tan * (tall ? 0.5625 : 1.8)) + 0.06,
        low: Math.tan(Math.atan2(l[2] - e[2], h) - Math.atan(tan) - 0.04),
      })
    }
    return last
  }
  /** Would something of this height at this place stand close before the camera, or before the name while the camera starts? */
  private inWay(p: Plan, x: number, y: number, top: number): boolean {
    const b = p.box,
      reach = top === CAR ? CARS : NEAR,
      r2 = (reach + 0.5) ** 2
    if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return false
    for (let i = 0; i < p.view.length; i++) {
      const s = p.view[i],
        u = x - s.x,
        v = y - s.y,
        d2 = u * u + v * v
      if (d2 > r2) continue
      const d = Math.sqrt(d2)
      if (d < 1.4) {
        if (s.z < top + 1) return true
        continue
      }
      const f = u * s.dx + v * s.dy
      if (f <= 0 || d2 + Math.max(0, s.z - top) ** 2 > (reach + 0.4) ** 2) continue
      if (Math.abs(Math.atan2(u * s.dy - v * s.dx, f)) < s.side + 0.45 / d && (top - s.z) / d > s.low) return true
    }
    return false
  }
  private plan(v: VisitDef): Plan {
    const N = this.net,
      p: Plan = { walks: [], shut: [], lines: [], until: 0, view: [], box: [1e9, 1e9, -1e9, -1e9] }
    p.until = Math.max(this.shapes(v.wide, false, p.view), this.shapes(v.tall, true, p.view))
    for (const s of p.view) {
      const m = CARS + 0.5,
        b = p.box
      b[0] = Math.min(b[0], s.x - m)
      b[1] = Math.min(b[1], s.y - m)
      b[2] = Math.max(b[2], s.x + m)
      b[3] = Math.max(b[3], s.y + m)
    }
    if (!p.view.length) return p
    N.walks.forEach((q, w) => {
      const L = q.line
      let a = -1,
        b = 0
      for (let i = 0; i < L.n; i++) {
        const x = L.x[i],
          y = L.y[i],
          j = Math.min(i + 1, L.n - 1),
          k = Math.max(0, j - 1),
          h = Math.atan2(L.y[j] - L.y[k], L.x[j] - L.x[k])
        let hit = false
        for (const r of [-q.half, 0, q.half])
          if (this.inWay(p, x + Math.sin(h) * r, y - Math.cos(h) * r, MAN)) hit = true
        if (hit) {
          if (a < 0) a = i * L.step
          b = i * L.step
        }
      }
      if (a >= 0) p.walks.push({ w, a: Math.max(0, a - 0.8), b: Math.min(L.len, b + 0.8) })
    })
    const shut = new Set<number>()
    for (let l = 0; l < N.off.length && l < N.len.length; l++) {
      let a = -1
      for (let i = 0; i < N.cnt[l]; i++) {
        const o = N.off[l] + i,
          h = N.H[o]
        for (const r of [-0.9, 0.9])
          if (this.inWay(p, N.X[o] - Math.sin(h) * r, N.Y[o] + Math.cos(h) * r, CAR)) {
            a = i * N.step[l]
            break
          }
        if (a >= 0) break
      }
      if (a < 0) continue
      if (N.kind[l] === LANE) {
        let at = a - 0.8
        const k0 = N.seg0[l]
        for (let k = k0 + N.segN[l] - 1; k >= k0; k--) {
          if (at < N.segStart[k] + 6.8) {
            at = k > k0 ? Math.min(at, N.segStop[k - 1]) : -1
            continue
          }
          at = Math.min(at, N.segStop[k])
          break
        }
        if (at > 0) {
          p.lines.push({ lane: l, at })
          continue
        }
      }
      shut.add(l)
    }
    p.shut = [...shut]
    return p
  }
  /** visit the cab comes to (or -1), metres to it, does the camera get out there */
  step(next: number, metres: number, outside: boolean): void {
    let n = this.t >= 0 && this.now >= 0 ? this.now : outside && next >= 0 && metres < 75 ? next : -1
    if (this.t >= 0 && n >= 0 && this.t > this.plans[n].until) n = -1
    if (this.t < 0 && n >= 0 && n === this.end) n = -1
    if (next !== this.end || metres > 90) {
      if (this.t < 0) this.end = -1
    }
    if (this.t < 0 && n >= 0 && n === this.now && this.T.time - this.since > 40) {
      this.end = n
      n = -1
    } /* nobody is held for ever */
    if (n !== this.now) {
      const had = this.now
      if (had >= 0) {
        this.set(had, false)
        if (this.t >= 0) this.end = had
      }
      this.now = n
      if (n >= 0) this.set(n, true)
    }
    const P = this.P
    if (this.t < 0) {
      if (this.hid) {
        for (let k = 0; k < P.count; k++) if (P.gone[k] === 1) P.gone[k] = 0
        this.hid = false
      }
      return
    }
    // whoever has not made it (waits at a zebra, say) is not drawn as long as the camera is close
    if (this.now >= 0)
      for (let k = 0; k < P.count; k++)
        if (P.gone[k] === 0 && this.inWay(this.plans[this.now], P.X[k], P.Y[k], MAN)) {
          P.gone[k] = 1
          this.hid = true
          this.late++
        }
  }
  private hid = false
  private since = 0
  /** people that had to be taken out of the picture, for the tests */ late = 0
  private set(n: number, on: boolean): void {
    const p = this.plans[n]
    for (const q of p.walks) this.P.shut(q.w, q.a, q.b, on, true)
    for (const l of p.shut) this.T.barred[l] += on ? 1 : -1
    for (const q of p.lines) this.T.halt[q.lane] = on ? q.at : 1e9
    this.T.halts += on ? p.lines.length + p.shut.length : -p.lines.length - p.shut.length
    this.since = this.T.time
  }
  hits(n: number, c: number): boolean {
    const T = this.T,
      x = Math.cos(T.H[c]),
      y = Math.sin(T.H[c])
    for (let s = -1; s < 2; s++)
      if (this.inWay(this.plans[n], T.X[c] + x * s * T.half[c] * 0.9, T.Y[c] + y * s * T.half[c] * 0.9, CAR))
        return true
    return false
  }
  /** Is anything that moves in the way at this moment? For the tests: number of cars and people. */
  inside(n: number): [number, number] {
    const p = this.plans[n],
      T = this.T,
      P = this.P
    let c = 0,
      m = 0
    for (let k = 1; k < T.n; k++) if (this.hits(n, k)) c++
    for (let k = 0; k < P.count; k++) if (!P.gone[k] && P.seen[k] && this.inWay(p, P.X[k], P.Y[k], MAN)) m++
    return [c, m]
  }
}
