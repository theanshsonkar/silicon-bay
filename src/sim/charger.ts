import { AXLE, LANE, type Net } from './net.ts'
import { clamp, dist, wrap } from './geom.ts'
import type { ChargerDef, P2 } from './mapformat.ts'
import type { People } from './people.ts'
import type { Rng } from './rng.ts'
import { RAIL, type Traffic } from './traffic.ts'
/** A car that stands or drives off the lanes, moved by a charging place */ export const AWAY = 3
export const IDLE = 0,
  COMING = 1,
  IN = 2,
  CHARGING = 3,
  BACK = 4,
  LEAVING = 5
/** Way in small equal steps. Off its ends it goes straight on. */
class Way {
  readonly x: Float64Array
  readonly y: Float64Array
  readonly n: number
  readonly len: number
  constructor(p: P2[], step = 0.1) {
    let L = 0
    for (let i = 1; i < p.length; i++) L += dist(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
    const n = (this.n = Math.max(2, Math.round(L / step) + 1))
    this.len = L
    this.x = new Float64Array(n)
    this.y = new Float64Array(n)
    let i = 1,
      a = 0,
      d = dist(p[1][0] - p[0][0], p[1][1] - p[0][1])
    for (let k = 0; k < n; k++) {
      const s = (L * k) / (n - 1)
      while (i < p.length - 1 && s > a + d) {
        a += d
        i++
        d = dist(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])
      }
      const t = d ? (s - a) / d : 0
      this.x[k] = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * t
      this.y[k] = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t
    }
  }
  put(s: number, out: Float64Array, o: number): void {
    const f = (s / this.len) * (this.n - 1),
      i = clamp(Math.floor(f), 0, this.n - 2),
      t = f - i
    out[o] = this.x[i] + (this.x[i + 1] - this.x[i]) * t
    out[o + 1] = this.y[i] + (this.y[i + 1] - this.y[i]) * t
  }
}
/** corners cut off four times: a soft line through the same places */
const soft = (p: P2[], n = 3): P2[] => {
  for (let k = 0; k < n; k++) {
    const q: P2[] = [p[0]]
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]]
      if (i) q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25])
      if (i + 2 < p.length) q.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    q.push(p[p.length - 1])
    p = q
  }
  return p
}
/** A quarter turn of radius r round a corner c between the directions a (coming) and b (going). */
const bend = (c: P2, a: P2, b: P2, r: number): P2[] =>
  Array.from({ length: 13 }, (_, i) => {
    const t = ((i / 12) * Math.PI) / 2
    return [
      c[0] - a[0] * r * (1 - Math.sin(t)) + b[0] * r * (1 - Math.cos(t)),
      c[1] - a[1] * r * (1 - Math.sin(t)) + b[1] * r * (1 - Math.cos(t)),
    ]
  })
interface Bay {
  into: Way
  back: Way
  out: Way
  /** metres of `into` until the car stands */ stop: number
}
/** Now and then a car of the traffic turns in, charges, and drives on. One visitor at a time. All of it off the lanes; the lane is only touched when there is room. */
export class Charger {
  readonly def: ChargerDef
  private T: Traffic
  private P: People
  private N: Net
  private rng: Rng
  state = IDLE
  car = -1
  bay = -1
  /** 0 to 1 while charging */ charge = 0
  private timer: number
  private u = 0
  private v = 0
  private hold = 0
  private readonly free: number[] = []
  private readonly bays: (Bay | null)[]
  readonly lane: number
  readonly inAt: number
  readonly outAt: number
  /** visitors so far */ count = 0
  /** crossing of the pavement: walk, from, to; for the way in and the way out, and the metres of the way before it */
  private cross: { walk: number; a: number; b: number }[][] = [[], []]
  private before = [0, 0]
  private at = new Float64Array(4)
  constructor(def: ChargerDef, N: Net, T: Traffic, P: People, rng: Rng) {
    this.def = def
    this.N = N
    this.T = T
    this.P = P
    this.rng = rng
    this.timer = rng.range(6, 20)
    const D = def.drive,
      find = (p: P2, h: number): [number, number] => {
        let b = 1e9,
          l = -1,
          s = 0
        for (let k = 0; k < N.links; k++)
          if (N.kind[k] === LANE)
            for (let i = N.off[k]; i < N.off[k] + N.cnt[k]; i++) {
              const d = dist(N.X[i] - p[0], N.Y[i] - p[1]) + (Math.abs(wrap(N.H[i] - h)) > 0.6 ? 99 : 0)
              if (d < b) {
                b = d
                l = k
                s = (i - N.off[k]) * N.step[k]
              }
            }
        return [b < 1.5 ? l : -1, s]
      }
    const e = D.length - 1,
      a = find(D[0], Math.atan2(D[1][1] - D[0][1], D[1][0] - D[0][0])),
      z = find(D[e], Math.atan2(D[e][1] - D[e - 1][1], D[e][0] - D[e - 1][0]))
    this.lane = a[0] === z[0] && z[1] > a[1] ? a[0] : -1
    this.inAt = a[1]
    this.outAt = z[1]
    this.bays = def.bays.map((b, i) => {
      if (b.car || this.lane < 0) return null
      const q = this.ways(b.at, b.heading, a[1])
      this.free.push(i)
      return q
    })
    if (!this.free.length) return
    // where the pavement is crossed
    const q = this.bays[this.free[0]]!
    ;[q.into, q.out].forEach((w, side) =>
      N.walks.forEach((W, i) => {
        if (W.kind !== 0) return
        let lo = 1e9,
          hi = -1
        for (let k = 0; k < W.line.n; k++)
          for (let j = 0; j < w.n; j += 3)
            if (dist(w.x[j] - W.line.x[k], w.y[j] - W.line.y[k]) < 1.75 && N.field.at(w.x[j], w.y[j]) < 2.4) {
              lo = Math.min(lo, k * W.line.step)
              hi = Math.max(hi, k * W.line.step)
            }
        if (hi >= 0) this.cross[side].push({ walk: i, a: lo, b: hi })
      }),
    )
    for (const side of [0, 1]) {
      const w = side ? q.out : q.into
      let j = 0
      const near = (k: number): boolean =>
        this.cross[side].some(c => {
          const l = N.walks[c.walk].line
          for (let m = Math.floor(c.a / l.step); m <= c.b / l.step; m++)
            if (dist(l.x[m] - w.x[k], l.y[m] - w.y[k]) < 3.2) return true
          return false
        })
      while (j < w.n && !near(j)) j++
      this.before[side] = j < w.n ? (j / (w.n - 1)) * w.len : 0
    }
  }
  get ok(): boolean {
    return this.free.length > 0
  }
  private ways(at: P2, h: number, inAt: number): Bay {
    const N = this.N,
      D = this.def.drive,
      n: P2 = [Math.cos(h), Math.sin(h)]
    let best = 1e9,
      seg = 1,
      C: P2 = at // corner: where the drive passes behind the bay
    for (let i = 1; i < D.length; i++) {
      const d: P2 = [D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]],
        L = dist(d[0], d[1]),
        x = d[0] * n[1] - d[1] * n[0]
      if (Math.abs(x) < L * 0.8) continue
      const t = ((at[0] - D[i - 1][0]) * n[1] - (at[1] - D[i - 1][1]) * n[0]) / x
      if (t < 0 || t > 1) continue
      const p: P2 = [D[i - 1][0] + d[0] * t, D[i - 1][1] + d[1] * t],
        f = (at[0] - p[0]) * n[0] + (at[1] - p[1]) * n[1]
      if (f > 0 && f < best) {
        best = f
        seg = i
        C = p
      }
    }
    const d: P2 = [D[seg][0] - D[seg - 1][0], D[seg][1] - D[seg - 1][1]],
      L = dist(d[0], d[1]),
      f: P2 = [d[0] / L, d[1] / L],
      r = 3.4,
      o = N.off[this.lane],
      X = (s: number): P2 => {
        const k = s / N.step[this.lane],
          j = clamp(Math.floor(k), 0, N.cnt[this.lane] - 2),
          i = o + j,
          t = k - j
        return [N.X[i] + (N.X[i + 1] - N.X[i]) * t, N.Y[i] + (N.Y[i + 1] - N.Y[i]) * t]
      }
    const lead = X(inAt - AXLE - 0.3),
      deep: P2 = [at[0] + n[0] * 4, at[1] + n[1] * 4],
      into = new Way([lead, ...soft(D.slice(0, seg), 3), ...bend(C, f, n, r), deep]),
      stop = into.len - 4
    // back out: straight until the nose is nearly free, then the tail swings against the direction of the drive
    const w = 0.9,
      E: P2 = [C[0] - n[0] * -w, C[1] - n[1] * -w],
      b: P2 = [-n[0], -n[1]],
      u: P2 = [-f[0], -f[1]],
      q: P2 = [E[0] + b[0] * w * 2, E[1] + b[1] * w * 2],
      arc = bend(q, b, u, 3.1),
      end = arc[arc.length - 1],
      far: P2 = [end[0] + u[0] * (AXLE + 1.2), end[1] + u[1] * (AXLE + 1.2)],
      back = new Way([[at[0] + n[0] * AXLE, at[1] + n[1] * AXLE], at, ...arc, far])
    const S: P2 = [end[0] + u[0] * 1.2, end[1] + u[1] * 1.2],
      join: P2 = [C[0] + f[0] * 5.5, C[1] + f[1] * 5.5],
      s: P2 = [S[0] + u[0] * AXLE, S[1] + u[1] * AXLE],
      rest = D.slice(seg),
      use = (rest[0][0] - join[0]) * f[0] + (rest[0][1] - join[1]) * f[1] > 0.5 ? [join, ...rest] : [...rest],
      out = new Way([s, ...soft([S, [S[0] + f[0] * 2.5, S[1] + f[1] * 2.5], ...use], 3), X(this.outAt + AXLE + 0.3)])
    return { into, back, out, stop }
  }
  /** Nobody on the crossing? With `take`, whoever comes waits before it. */
  private clear(side: number): boolean {
    const P = this.P
    for (const c of this.cross[side])
      for (let g = 0; g < P.groups; g++) {
        const b = (P.size[g] - 1) * 0.85 + 0.5
        for (let k = 0; k < 2; k++) {
          const w = k ? P.before(g) : P.w[g]
          if (w !== c.walk || P.state[g] === 3) continue
          const L = this.N.walks[w].line.len,
            d = k ? P.beforeDir(g) : P.dir[g],
            s = P.s[g] + (k ? L : 0),
            x = d > 0 ? s : L - s,
            y = d > 0 ? s - b : L - s + b,
            lo = Math.min(x, y),
            hi = Math.max(x, y)
          if (hi > c.a - 0.55 && lo < c.b + 0.55)
            return false /* who waits stands .9 to .6 before the crossing (people.ts, barred): never counted here, or both would wait for ever */
        }
      }
    return true
  }
  private block(side: number, on: boolean): void {
    for (const c of this.cross[side]) this.P.shut(c.walk, c.a - 0.9, c.b + 0.9, on)
  }
  /** first = also the pose before is this one (a car that was not on any way of ours) */
  private pose(w: Way, u: number, back: boolean, ds: number): void {
    const T = this.T,
      c = this.car,
      A = this.at
    w.put(u - AXLE, A, 0)
    w.put(u + AXLE, A, 2)
    const h = Math.atan2(A[3] - A[1], A[2] - A[0]) + (back ? Math.PI : 0)
    T.PX[c] = T.X[c]
    T.PY[c] = T.Y[c]
    T.PZ[c] = T.Z[c]
    const was = T.H[c]
    T.X[c] = (A[0] + A[2]) / 2
    T.Y[c] = (A[1] + A[3]) / 2
    T.PN[c] = T.N[c]
    T.Z[c] = 0
    T.N[c] = 0
    T.H[c] = was + wrap(h - was)
    T.PH[c] = was
    T.v[c] = this.v
    T.odo[c] += ds
  }
  /** Moves along a way towards `end`, soft at both ends. true = there */
  private go(w: Way, end: number, top: number, back: boolean, dt: number): boolean {
    const want = Math.min(top, Math.sqrt(2 * 1.1 * Math.max(0, end - this.u)) + 0.03)
    this.v = want > this.v ? Math.min(want, this.v + 1.3 * dt) : Math.max(want, this.v - 3 * dt)
    const ds = Math.min(this.v * dt, Math.max(0, end - this.u))
    this.u += ds
    this.pose(w, this.u, back, ds)
    return end - this.u < 0.02
  }
  /** The cab on its tour is on its way to this place: nobody turns off or in before it. */
  private cabComes(at: number): boolean {
    const T = this.T
    if (!T.express) return false
    const d = T.distanceTo(0, this.lane, at)
    return d >= 0 && d < 150
  }
  step(dt: number): void {
    if (!this.free.length) return
    const T = this.T,
      D = this.def,
      c = this.car
    if (this.state === IDLE) {
      if ((this.timer -= dt) > 0) return
      const l = this.lane // a car or a gold cab that comes along, far enough away to slow down softly
      for (let o = T.tail[l]; o > 0; o = T.ahead[o]) {
        const d = this.inAt - T.s[o]
        if (
          T.kind[o] < 1 ||
          T.kind[o] > 3 ||
          d < 9 ||
          d < (T.v[o] * T.v[o] - D.speed * D.speed) / 2.6 + 3 /* it must be able to slow down softly */ ||
          d > 45 ||
          T.escort[o] ||
          this.cabComes(this.inAt)
        )
          continue
        this.car = o
        this.state = COMING
        this.bay = this.free[this.rng.int(this.free.length)]
        T.guest = o
        T.guestAt = this.inAt
        T.guestV = D.speed
        return
      }
      return
    }
    if (this.state === COMING) {
      if (T.mode[c] !== RAIL || T.path[c * 12 + 1] !== this.lane) {
        this.drop()
        return
      }
      const left = this.inAt - T.s[c]
      if (left < 5) {
        this.block(0, true)
        T.guestV = this.clear(0) ? D.speed : 0
      }
      if (left > 0.25 || !T.guestV) return // it waits in its lane until the pavement is free, and knows it in time to stop at the right place
      T.guest = -1
      T.guestV = D.speed
      this.v = Math.min(T.v[c], D.speed)
      this.u = AXLE + 0.3 - Math.max(-0.3, left)
      T.lift(c, AWAY)
      this.state = IN
      this.count++
      T.shut = this.lane
      T.shutAt = this.inAt - left - T.half[c] - 1.9
      return
    }
    const B = this.bays[this.bay]!
    if (this.state === IN) {
      if (this.go(B.into, B.stop, B.stop - this.u < 9 ? 1.6 : D.speed, false, dt)) {
        this.state = CHARGING
        this.v = 0
        this.charge = 0
        this.timer = this.hold = this.rng.range(20, 40)
      }
      if (T.shut === this.lane) {
        T.shutAt = this.inAt + this.u - AXLE - 0.3 - T.half[c] - 1.9
        if (this.u > AXLE + 13) T.shut = -1
      }
      if (this.u > this.before[0] + 9) this.block(0, false)
      return
    }
    if (this.state === CHARGING) {
      this.pose(B.into, B.stop, false, 0)
      this.timer -= dt
      this.charge = 1 - Math.max(0, this.timer) / this.hold
      if (this.timer <= 0) {
        this.state = BACK
        this.u = AXLE
      }
      return
    }
    if (this.state === BACK) {
      if (this.go(B.back, B.back.len - AXLE, 1.1, true, dt)) {
        this.state = LEAVING
        this.u = AXLE
        this.v = 0
        this.charge = 0
        this.timer = 0.6
      }
      return
    }
    // leaving: first to the pavement, then over it and into the lane in one go
    if (this.timer > 0) {
      this.timer -= dt
      this.pose(B.out, this.u, false, 0)
      return
    }
    const w = B.out,
      stand = Math.max(AXLE, this.before[1] - T.half[c] - 0.4),
      end = w.len - AXLE - 0.3
    if (!this.hold2) {
      if (this.go(w, stand, D.speed, false, dt) || stand - this.u < 1) {
        this.block(1, true)
        if (this.clear(1) && this.laneFree() && !this.cabComes(this.outAt)) {
          this.hold2 = true
          T.shut = this.lane
          T.shutAt = this.outAt - 14
        }
      }
      return
    }
    if (this.go(w, end + 0.5, D.speed * 1.5, false, dt) || this.u >= end) {
      if (!T.fits(c, this.lane, this.outAt, 1.5)) {
        this.v = 0
        return
      }
      const v = this.v
      T.put(c, this.lane, this.outAt + this.u - end)
      T.v[c] = v
      T.a[c] = 0
      T.shut = -1
      this.block(1, false)
      this.drop()
    }
  }
  private hold2 = false
  private drop(): void {
    this.T.guest = -1
    this.block(0, false)
    this.block(1, false)
    this.car = this.bay = -1
    this.state = IDLE
    this.hold2 = false
    this.timer = this.rng.range(20, 55)
  }
  /** Nobody on the lane where it wants to go, and nobody who could not stop in time. */
  private laneFree(): boolean {
    const T = this.T
    for (let o = T.tail[this.lane]; o >= 0; o = T.ahead[o]) {
      const d = this.outAt - T.s[o]
      if (d > -9 && d < 14 + 6 + (T.v[o] * T.v[o]) / 3) return false
    }
    return !(
      T.cabFree &&
      dist(
        T.cabX - this.def.drive[this.def.drive.length - 1][0],
        T.cabY - this.def.drive[this.def.drive.length - 1][1],
      ) < 16
    )
  }
}
