import { LANE, LOOP, type Net } from './net.ts'
import { boxesTouch, clamp, wrap, dist } from './geom.ts'
import { innerLanes, Router } from './route.ts'
import { FREE, GONE, RAIL, type Traffic } from './traffic.ts'
import type { People } from './people.ts'

/** What the cab is doing. TOUR: drives by itself. DRIVE: the visitor steers. BACK: finds its lane again. JUMP: fades out here and in there. */
export const TOUR = 0,
  DRIVE = 1,
  BACK = 2,
  JUMP = 3
const L = 2.15,
  W = 0.93,
  BASE = 2.7,
  STEER = 0.62,
  POWER = 16

/** 0 to 1, soft at both ends: neither the slope nor the bend begins with a jump */ const aside = (
  u: number,
): number => {
  const v = clamp(u, 0, 1)
  return v * v * v * (10 - v * (15 - 6 * v))
}
/** metres after the last point of the way out in which it may still draw in */ const REACH = 3
export class Cab {
  readonly net: Net
  private T: Traffic
  private P: People
  private R: Router
  mode = TOUR
  // the tour
  readonly order: Int32Array // stop numbers in driving order
  /** place in `order` the cab drives to now */ goal = 0
  private planS = 0
  private routeN = 0
  private routeI = 0
  private route: Int32Array
  /** 1 = drives, 0 stands at a stop */ readonly passed: Int32Array
  readonly passedAt: Float64Array
  dwell = 0
  private leave = 1e9
  /** doors 0 to 1 */ door = 0
  /** in the bay: they open and shut when so many seconds are left */ private opens = 3.7
  private shuts = 2
  /** 1 = there, 0 = invisible (only during a jump) */ fade = 1
  private jumpTo = -1
  private jumpWait = 0
  // the visitor's wishes: -1 to 1
  gas = 0
  steer = 0
  /** drive towards a place on the ground (mouse, touch) */ aiming = false
  aimX = 0
  aimY = 0
  idle = 0
  // steering by hand
  private wheel = 0
  private link = -1
  private linkS = 0
  private linkE = 0
  private linkH = 0
  private rev = 0
  private stuck = 0
  private backTime = 0
  private stood = 0
  private offX = 0
  private offH = 0
  /** for the picture: leaning in bends and nodding when braking, radians */ roll = 0
  pitch = 0
  private rv = 0
  private pv = 0
  yawRate = 0
  private inner: Set<number>
  /** with the outer roads that have a turning circle */ private round: Set<number>
  constructor(net: Net, T: Traffic, P: People) {
    this.net = net
    this.T = T
    this.P = P
    this.R = new Router(net)
    this.route = new Int32Array(net.links + 2)
    this.inner = innerLanes(net)
    this.round = net.open.size ? innerLanes(net, net.open) : this.inner
    this.order = net.tour.stops
    this.passed = new Int32Array(net.stops.length)
    this.passedAt = new Float64Array(net.stops.length).fill(-1)
    T.chooser = last => this.choose(last)
    // starts a little before the first stop
    const s = net.stops[this.order[0]]
    if (s) {
      let l = s.lane,
        at = Math.max(net.segStart[net.seg0[l]] + L + 0.5, s.s - 25)
      if (at > s.s) at = s.s
      T.put(0, l, at)
      this.plan(0)
    }
  }
  /** From here to a goal: first the shortest way, then on along the closed way of the tour. */
  private plan(goal: number): void {
    this.goal = goal
    this.planS = this.T.s[0]
    this.routeN = this.routeI = 0
    this.loopI = -1
    this.leave = 1e9
    this.dwell = 0
  }
  /** Next link for the tour after `last`. */
  private choose(last: number): number {
    const L = this.net.tour.links
    if (!this.order.length || !L.length || (this.mode !== TOUR && this.mode !== JUMP)) return -1
    if (this.routeI < this.routeN) return this.route[this.routeI++]
    if (this.loopI < 0) {
      const S = this.net.stops[this.order[this.goal]]
      if (this.R.find(last, this.planS, S.lane, S.s) < 0) return -1
      this.loopI = this.net.tour.at[this.goal]
      if (this.R.count) {
        for (let i = 0; i < this.R.count; i++) this.route[i] = this.R.out[i]
        this.routeN = this.R.count
        this.routeI = 1
        return this.route[0]
      }
    }
    this.loopI = (this.loopI + 1) % L.length
    return L[this.loopI]
  }
  private loopI = -1
  get x(): number {
    return this.T.X[0]
  }
  get y(): number {
    return this.T.Y[0]
  }
  get h(): number {
    return this.T.H[0]
  }
  get speed(): number {
    return this.mode === DRIVE || this.mode === BACK ? this.T.cabV : this.T.v[0]
  }

  /** The visitor takes over. */
  take(): void {
    const T = this.T
    if (this.mode === JUMP || (this.mode === TOUR && this.shut(T.path[1]))) return
    this.idle = 0
    this.wish = -1
    if (this.mode === DRIVE) return
    if (this.parked) {
      const p = this.parked
      this.parked = null
      T.mode[0] = FREE
      T.path[1] = p.lane
      T.s[0] = p.s
      T.cabX = p.x
      T.cabY = p.y
      T.cabH = p.h
      T.cabV = 0
      this.link = p.lane
      this.linkS = p.s
      T.cabFree = true
      T.cabSide = T.cabTurn = 0
      this.wheel = 0
      this.offX = this.offH = 0
      this.wait = 0
      this.door = 0
    } else if (this.mode === TOUR) {
      this.way = null
      T.cabX = T.X[0]
      T.cabY = T.Y[0]
      T.cabH = T.H[0]
      T.cabV = T.v[0]
      this.link = T.path[1]
      this.linkS = T.s[0]
      T.lift(0, FREE)
      T.cabFree = true
      T.cabSide = T.cabTurn = 0
      this.wheel = 0
      this.offX = this.offH = 0
    }
    this.mode = DRIVE
    this.dwell = 0
    this.gas = this.steer = 0
    this.aiming = false
  }
  /** Gives the wheel back: the cab finds a lane and goes on with the tour at the next company on its way. */
  release(): void {
    if (this.mode === DRIVE) {
      this.mode = BACK
      this.backTime = this.stood = 0
      this.rev = 0
      this.stuck = 0
      this.gas = this.steer = 0
      this.aiming = false
    }
  }
  /** Fades out and stands shortly before this company. */
  jump(stop: number): boolean {
    const g = this.order.indexOf(stop)
    if (g < 0 || this.mode === JUMP) return false
    this.parked = null
    this.way = null
    this.jumpTo = g
    this.jumpWait = 0
    this.mode = JUMP
    return true
  }
  /** Puts the cab on the lane nearest to a place at once, for the film: `dir` = wanted direction (or null), `wait` = seconds it still stands there, `speed` = how fast it already drives. false = no room */
  place(x: number, y: number, dir: number | null, wait = 0, speed = 0): boolean {
    const N = this.net,
      T = this.T
    let best = 1e9,
      bl = -1,
      bs = 0
    for (let l = 0; l < N.links; l++) {
      if (N.kind[l] !== LANE || N.laneGate[l] || !this.inner.has(l)) continue
      const o = N.off[l]
      for (let k = 0; k < N.cnt[l]; k += 2) {
        const d = dist(N.X[o + k] - x, N.Y[o + k] - y) + (dir === null ? 0 : 5 * Math.abs(wrap(N.H[o + k] - dir)))
        if (d < best) {
          best = d
          bl = l
          bs = k * N.step[l]
        }
      }
    }
    if (bl < 0) return false
    this.parked = null
    this.way = null
    if (T.mode[0] === RAIL) T.lift(0, GONE)
    else T.mode[0] = GONE
    T.cabFree = false
    T.cabV = 0
    for (let k = 0; k < 21; k++) {
      const s = bs + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.5
      if (s > L && s < N.len[bl] - L && T.fits(0, bl, s, 1)) {
        this.link = bl
        this.linkS = s
        this.fade = 1
        this.door = 0
        this.settleAt(bl, s, this.nextStop())
        this.wait = wait
        T.v[0] = this.lastV = speed
        return true
      }
    }
    this.link = bl
    this.linkS = bs
    this.jumpTo = this.nextStop()
    this.jumpWait = 0
    this.mode = JUMP
    return false
  }
  private wait = 0
  /** In the bay: it goes in so many seconds at the latest (the opening was skipped). */ soon(s: number): void {
    if (this.parked && this.wait > s) {
      this.wait = s
      this.opens = 0
    }
  }
  /** Stands for this short while. */ pause(): void {
    this.wait = Math.max(this.wait, 0.1)
  }
  /** Waiting in a bay beside the road (the start): place and direction. From there it leaves when its time has come and the lane is free. */ parked: {
    x: number
    y: number
    h: number
    lane: number
    s: number
    goal: number
    speed: number
    way: Float64Array
  } | null = null
  private way: Float64Array | null = null
  private wayN = 0
  private way0 = 0
  private wayV = 5
  /** Puts the cab into the bay of the map's start. wait = seconds it stands there at least. Without a bay it stands on the lane. */
  /** so many seconds until it leaves the bay */ until(s: number): void {
    if (this.parked) this.wait = s
  }
  park(wait: number, opens = 3.7, shuts = 2): void {
    this.opens = opens
    this.shuts = shuts
    const D = this.net.map.start,
      N = this.net,
      T = this.T
    if (!D) return
    const h = (D.dir * Math.PI) / 180
    if (!D.out?.length) {
      this.place(D.at[0], D.at[1], h, wait)
      return
    }
    const e = D.out[D.out.length - 1]
    let best = 1e9,
      lane = -1
    for (let l = 0; l < N.links; l++)
      if (N.kind[l] === LANE) {
        const o = N.off[l]
        for (let k = 0; k < N.cnt[l]; k += 2) {
          const d = dist(N.X[o + k] - e[0], N.Y[o + k] - e[1]) + 5 * Math.abs(wrap(N.H[o + k] - h))
          if (d < best) {
            best = d
            lane = l
          }
        }
      }
    if (lane < 0) return
    // the way out as metres along the lane and metres to its right
    const pts = [D.at, ...D.out.slice(1)],
      o = N.off[lane],
      way = new Float64Array(pts.length * 2)
    pts.forEach((p, i) => {
      let m = 1e9
      for (let k = 0; k < N.cnt[lane]; k++) {
        const dx = p[0] - N.X[o + k],
          dy = p[1] - N.Y[o + k],
          q = dx * dx + dy * dy
        if (q < m) {
          m = q
          const a = N.H[o + k]
          way[i * 2] = k * N.step[lane] + dx * Math.cos(a) + dy * Math.sin(a)
          way[i * 2 + 1] = dx * Math.sin(a) - dy * Math.cos(a)
        }
      }
    })
    if (T.mode[0] === RAIL) T.lift(0, GONE)
    else T.mode[0] = GONE
    T.cabFree = false
    T.cabV = T.v[0] = T.a[0] = 0
    this.link = lane
    this.linkS = way[0]
    const first = this.order.findIndex(i => N.stops[i].building === D.first)
    this.parked = {
      x: D.at[0],
      y: D.at[1],
      h,
      lane,
      s: way[0],
      goal: first >= 0 ? first : this.nextStop(),
      speed: D.speed ?? 5,
      way,
    }
    this.mode = TOUR
    this.wait = wait
    this.door = 0
    this.fade = 1
    this.way = null
    this.offX = this.offH = this.sideTurn = 0
    T.cabSide = T.cabTurn = 0
    this.stay()
  }
  private stay(): void {
    const p = this.parked!,
      T = this.T
    T.X[0] = T.PX[0] = p.x
    T.Y[0] = T.PY[0] = p.y
    T.H[0] = T.PH[0] = p.h
    T.Z[0] = T.PZ[0] = T.N[0] = T.PN[0] = 0
    T.seen[0] = 1
    T.piece[0] = this.net.field.pieceAt(p.x, p.y)
  }
  /** Metres to the right of the lane and slope of the way out, this far along the lane: one soft curve from the bay to the lane, its slope and its bend begin and end at nothing. The points of the map say where it begins and ends. */
  private wayAt(s: number): [number, number] {
    const w = this.way!,
      a = w[0],
      b = this.wayN,
      u = clamp((s - a) / (b - a), 0, 1),
      v = 1 - u
    return [w[1] * v * v * v * (1 + 3 * u + 6 * u * u), (-30 * w[1] * u * u * v * v) / (b - a)]
  }
  /** How far to the right of its lane the cab will be in d metres. */ sideAt(d: number): number {
    return this.way && this.mode === TOUR ? this.wayAt(this.T.odo[0] - this.way0 + d)[0] : this.T.cabSide
  }
  /** a camera waits outside at the stops: then the cab halts there and rolls on slowly where it goes along. Without it the cab drives by */ outside = false
  /** visit of the next stop (or -1) and metres to it */ nextVisit = -1
  nextIn = 1e9
  /** not faster than this while the camera goes along, 0 = as usual */ along = 0
  /** The camera has seen enough: on. */
  /** On with the drive. visit: the stop the camera has left; if the cab is only just rolling up to it, it does not wait there */
  go(visit = -1): void {
    if (this.dwell > 0.25) this.dwell = 0.25
    else if (visit >= 0) this.past = visit
  }
  private past = -1
  /** Drives to this company by the shortest way. */
  driveTo(stop: number): boolean {
    const g = this.order.indexOf(stop),
      T = this.T
    if (g < 0) return false
    this.past = -1
    if (this.mode === JUMP) {
      this.jumpTo = g
      return true
    }
    if (this.mode !== TOUR) {
      this.wish = g
      this.release()
      return true
    } // first back to a lane, then there
    if (this.dwell > 0) {
      this.passed[this.order[this.goal]]++
      this.passedAt[this.order[this.goal]] = T.time
    }
    if (!this.parked) this.wait = Math.min(this.wait, 0.5)
    if (this.parked) {
      this.parked.goal = g
      this.wait = Math.min(this.wait, 1)
      return true
    }
    T.forget(0)
    const last = T.last(0)
    this.plan(g)
    this.leaves()
    this.planS = last === T.path[1] ? T.s[0] + 6 : 0
    return true
  }

  /** wanted while the visitor still steers: the company to drive to afterwards, or -1 */ private wish = -1
  private next(): number {
    const g = this.wish >= 0 ? this.wish : this.nextStop()
    this.wish = -1
    return g
  }
  /** the company it is driving to (index in net.stops) */ get to(): number {
    return this.order.length && this.mode === TOUR ? this.order[this.parked ? this.parked.goal : this.goal] : -1
  }
  /** metres to it, or -1 */ get left(): number {
    if (this.mode !== TOUR || this.parked || !this.order.length) return -1
    const S = this.net.stops[this.order[this.goal]]
    return this.T.distanceTo(0, S.lane, S.s)
  }
  /** Stands or drives at this company at once: for the moment in which the picture is hidden. Whoever stands there makes room. */
  arrive(stop: number): boolean {
    const S = this.net.stops[stop],
      g = this.order.indexOf(stop)
    if (g < 0) return false
    this.vanish()
    for (const force of [false, true])
      for (let d = 0; d < 17; d++) if (this.stands(S.lane, S.s - d, g, force)) return true
    this.jumpTo = g
    this.jumpWait = 0
    this.mode = JUMP
    return false
  }
  /** The same in a row of small companies, at metre t of its visit. Gives the metre it really is at, or -1. */
  enter(visit: number, t: number, speed: number): number {
    this.vanish()
    for (const force of [false, true])
      for (let k = 0; k < 60; k++) {
        const q = t + (k % 2 ? -1 : 1) * Math.ceil(k / 2) /* in a bend it cannot stand: then before or behind it */
        if (q < 0 || !this.net.row(visit, q, this.pl) || this.net.kind[this.pl[0]] !== LANE) continue
        this.link = this.pl[0]
        this.linkS = this.pl[1]
        if (this.stands(this.link, this.linkS, this.nextStop(), force)) {
          this.T.v[0] = this.lastV = speed
          return q
        }
      }
    this.jumpTo = this.order.findIndex(i => this.net.stops[i].visit === visit)
    this.jumpWait = 0
    this.mode = JUMP
    return -1
  }
  /** the metre of this row the cab is at now, or -1 */
  rowAt(visit: number, to: number): number {
    const T = this.T
    if (this.mode !== TOUR || this.parked) return -1
    for (let t = 0; t <= to; t++)
      if (this.net.row(visit, t, this.pl) && this.pl[0] === T.path[1] && Math.abs(this.pl[1] - T.s[0]) <= 0.5)
        return t + T.s[0] - this.pl[1]
    return -1
  }
  private pl = new Float64Array(2)
  private stands(l: number, s: number, goal: number, force: boolean): boolean {
    const N = this.net,
      T = this.T,
      o = N.off[l] + Math.round(s / N.step[l])
    if (s < L || !(force ? T.clear(l, s, N.X[o], N.Y[o]) : T.fits(0, l, s, 2))) return false
    this.link = l
    this.linkS = s
    this.settleAt(l, s, goal)
    return true
  }
  private vanish(): void {
    const T = this.T
    if (T.mode[0] === RAIL) T.lift(0, GONE)
    else T.mode[0] = GONE
    this.parked = null
    this.way = null
    this.wish = this.past = -1
    T.cabFree = false
    T.cabV = 0
    this.wait = 0
    this.door = 0
    this.fade = 1
    this.gas = this.steer = 0
    this.aiming = false
    this.along = 0
  }

  step(dt: number): void {
    const T = this.T,
      h0 = T.H[0]
    if (this.mode !== JUMP && this.fade < 1) this.fade = Math.min(1, this.fade + dt * 2.6)
    T.express = this.mode === TOUR && this.order.length > 0
    T.expressIn = this.dwell > 0 || this.wait > 0 ? 1.5 : 0
    if (this.mode === TOUR) this.tour(dt)
    else if (this.mode === JUMP) this.jumping(dt)
    else this.free(dt)
    if (this.mode === DRIVE || this.mode === BACK) {
      T.PX[0] = T.X[0]
      T.PY[0] = T.Y[0]
      T.PZ[0] = T.Z[0]
      T.PN[0] = T.N[0]
      T.X[0] = T.cabX
      T.Y[0] = T.cabY
      T.PH[0] = T.cabH - wrap(T.cabH - T.H[0])
      T.H[0] = T.cabH
      T.stand(0)
      T.seen[0] = 1
      T.piece[0] = this.net.field.pieceAt(T.cabX, T.cabY)
      this.lean(dt, (T.cabV - this.lastV) / dt, h0)
    }
    this.lastV = this.speed
  }
  private lastV = 0
  /** Called after the traffic has moved: body movement for the picture. */
  after(dt: number, h0: number): void {
    if (this.mode === TOUR) this.lean(dt, this.T.a[0], h0)
  }
  private lean(dt: number, a: number, h0: number): void {
    this.yawRate = wrap(this.T.H[0] - h0) / dt
    const lat = this.yawRate * this.speed,
      tr = clamp(lat * 0.014, -0.045, 0.045),
      tp = clamp(-a * 0.011, -0.03, 0.03)
    this.rv += ((tr - this.roll) * 60 - this.rv * 11) * dt
    this.roll += this.rv * dt
    this.pv += ((tp - this.pitch) * 60 - this.pv * 11) * dt
    this.pitch += this.pv * dt
  }

  private tour(dt: number): void {
    const T = this.T,
      N = this.net
    T.cabLimit = 99
    T.cabStop = 1e9
    T.cabSoft = false
    this.settle(dt)
    if (!this.order.length) return
    if (this.parked) {
      const p = this.parked
      this.stay()
      this.wait -= dt
      this.door = clamp(
        this.door + clamp((this.wait > this.shuts && this.wait < this.opens ? 1 : 0) - this.door, -dt * 0.9, dt * 0.9),
        0,
        1,
      )
      if (this.wait > 0 || this.door > 0 || !T.fits(0, p.lane, p.s, 5)) return
      const { lane, s, goal, way } = p
      this.parked = null
      this.settleAt(lane, s, goal)
      this.way = way
      this.wayN = way[way.length - 2] + REACH
      this.way0 = T.odo[0] - s
      this.wayV = p.speed
      const [o, k] = this.wayAt(s)
      T.cabSide = o
      T.cabTurn = -Math.atan(k)
      T.X[0] = T.PX[0] = p.x
      T.Y[0] = T.PY[0] = p.y
      T.H[0] = T.PH[0] = p.h
    }
    if (this.way) {
      const s = T.odo[0] - this.way0
      if (s >= this.wayN) {
        this.way = null
        this.sideTurn = 0
        T.cabSide = T.cabTurn = 0
      } else {
        const [o, k] = this.wayAt(s)
        T.cabSide = o
        T.cabTurn = -Math.atan(k)
        T.cabLimit = this.wayV
        T.cabSoft = true
        return
      }
    }
    if (this.wait > 0) {
      this.wait -= dt
      T.cabStop = 0
      this.door = clamp(this.door + clamp((this.wait > 2.2 ? 1 : 0) - this.door, -dt * 0.8, dt * 0.9), 0, 1)
      return
    }
    const S = N.stops[this.order[this.goal]],
      V = N.map.visits,
      halt = S.halt && (!V || this.outside)
    let side = 0,
      out = 0
    this.nextVisit = -1
    this.nextIn = 1e9
    if (this.along > 0) T.cabLimit = this.along
    if (this.dwell > 0) {
      this.dwell -= dt
      T.cabStop = 0
      side = 1
      const want = !V && this.dwell > 1.4 && this.dwell < 5.2 ? 1 : 0
      this.door += clamp(want - this.door, -dt * 0.8, dt * 0.9)
      if (this.dwell <= 0) {
        this.arrived()
        this.leaves()
      }
    } else {
      this.door = Math.max(0, this.door - dt)
      const d = T.distanceTo(0, S.lane, S.s)
      if (d >= 0 && S.visit >= 0) {
        this.nextVisit = S.visit
        this.nextIn = d
        const v = V![S.visit]
        if (v.to && this.outside && d < 60)
          T.cabLimit = Math.min(T.cabLimit, Math.sqrt(v.speed! * v.speed! + 3 * Math.max(0, d - 14)))
      }
      if (halt) {
        if (d >= 0) {
          T.cabStop = this.door > 0 ? 0 : d
          side = 1 - clamp(d / 14, 0, 1)
          if (d < 0.35 && T.v[0] < 0.05) this.dwell = V ? (S.visit === this.past ? 0.1 : V[S.visit].seconds + 6) : 5.8
        }
      } else if (d >= 0) {
        if (!V && d < 60) T.cabLimit = Math.sqrt(150 + 3.6 * Math.max(0, d - 6))
        if (d < 0.5) this.arrived()
        const S2 = N.stops[this.order[(this.goal + 1) % this.order.length]]
        if (S2.halt && d < 60 && (!V || this.outside)) {
          const e = T.distanceTo(0, S2.lane, S2.s)
          if (e > d) T.cabStop = e
        } // two companies close together: the stop behind counts already
      }
      const gone = T.odo[0] - this.leave
      if (gone >= 0 && gone < 8) T.cabSoft = true
      if (gone >= 0 && gone < 14) out = this.was * aside(1 - gone / 14)
    }
    // draws aside at a stop, softly along the way and not by time
    const old = T.cabSide - this.offX,
      most = 0.16 * T.v[0] * dt,
      now = old + clamp(Math.max(out, this.room(S.lane) * aside(side)) - old, -most, most)
    if (T.v[0] > 0.05)
      this.sideTurn += (clamp((now - old) / (T.v[0] * dt), -0.2, 0.2) - this.sideTurn) * Math.min(1, dt * 9) // the nose points where it goes; while it stands it does not turn
    T.cabSide = now + this.offX
    T.cabTurn = this.offH - this.sideTurn
  }
  private sideTurn = 0
  /** how far it draws aside at a stop on this lane, metres */ private room(l: number): number {
    const N = this.net
    return clamp((N.kind[l] === LANE ? N.roads[N.edges[N.owner[l]].road].def.width / 4 : 2) - W - 0.4, 0, 1)
  }
  /** it goes on: from as far aside as it stands now, back to the middle of the lane */ private leaves(): void {
    this.leave = this.T.odo[0]
    this.was = Math.max(0, this.T.cabSide - this.offX)
  }
  private was = 0
  private arrived(): void {
    this.past = -1
    const i = this.order[this.goal]
    this.passed[i]++
    this.passedAt[i] = this.T.time
    this.goal = (this.goal + 1) % this.order.length
  }
  private settle(dt: number): void {
    const k = Math.exp(-dt * 1.6)
    this.offX *= k
    this.offH *= k
    if (Math.abs(this.offX) < 1e-3) this.offX = 0
    if (Math.abs(this.offH) < 1e-4) this.offH = 0
  }

  private jumping(dt: number): void {
    const T = this.T
    if (T.mode[0] !== GONE) {
      // fading out
      this.fade = Math.max(0, this.fade - dt * 2.6)
      T.cabStop = 0
      if (T.mode[0] === FREE) {
        T.cabV *= Math.exp(-dt * 5)
        T.PX[0] = T.X[0]
        T.PY[0] = T.Y[0]
        T.PH[0] = T.H[0]
      }
      if (this.fade === 0) {
        if (T.mode[0] === RAIL) T.lift(0, GONE)
        else T.mode[0] = GONE
        T.cabFree = false
        T.v[0] = T.a[0] = 0
        T.cabV = 0
        this.door = 0
      }
      return
    }
    const S = this.net.stops[this.order[this.jumpTo]]
    this.jumpWait += dt
    for (let d = 16; d >= 0; d -= 2) {
      const s = S.s - d
      if (s > L && T.fits(0, S.lane, s, 2)) {
        this.settleAt(S.lane, s, this.jumpTo)
        return
      }
    }
    // the street before the company is full: any free place on a lane that leads there
    if (this.jumpWait > 2)
      for (let l = 0; l < this.net.links; l++)
        if (
          this.net.next[l].length &&
          this.net.kind[l] === LANE &&
          !this.net.laneGate[l] &&
          T.fits(0, l, this.net.len[l] / 2, 3) &&
          this.jumpWait > 2 + ((l * 7) % 11) * 0.3
        ) {
          this.settleAt(l, this.net.len[l] / 2, this.jumpTo)
          return
        }
  }
  private settleAt(l: number, s: number, goal: number): void {
    const T = this.T
    this.mode = TOUR
    T.cabSide = T.cabTurn = this.offX = this.offH = this.sideTurn = 0
    T.v[0] = T.a[0] = 0
    T.put(0, l, s)
    T.seen[0] = 1
    this.plan(goal)
    this.roll = this.pitch = 0
    this.was = 0
    const S =
      this.net.stops[
        this.order[this.goal]
      ] /* put down close to a stop: it stands aside at once, as if it had driven there */
    if (S?.halt && (!this.net.map.visits || this.outside)) {
      const d = T.distanceTo(0, S.lane, S.s)
      if (d >= 0 && d < 14) {
        T.cabSide = this.room(S.lane) * aside(1 - d / 14)
        T.pose(0)
        T.PX[0] = T.X[0]
        T.PY[0] = T.Y[0]
        T.PH[0] = T.H[0]
      }
    }
  }

  /** Nearest lane or curve in driving direction; every few steps the whole city, in between only near the last one. */
  private scan = 0
  private locate(): void {
    const N = this.net,
      T = this.T,
      x = T.cabX,
      y = T.cabY,
      h = T.cabH,
      wide = this.scan-- <= 0 || this.link < 0
    if (wide) this.scan = 5
    let best = 1e9,
      bl = this.link,
      bi = 0
    for (let l = 0; l < N.links; l++) {
      if (this.shut(l) || (!wide && l !== this.link && !N.next[this.link].includes(l))) continue
      const o = N.off[l],
        n = N.cnt[l],
        j = wide ? 3 : 1
      for (let k = 0; k < n; k += j) {
        const dx = N.X[o + k] - x,
          dy = N.Y[o + k] - y,
          d = dx * dx + dy * dy
        if (d > 150) {
          k += Math.max(0, Math.floor((Math.sqrt(d) - 12) / 0.5) - j)
          continue
        }
        const c = Math.sqrt(d) + 4 * Math.abs(wrap(N.H[o + k] - h)) - (l === this.link ? 0.4 : 0)
        if (c < best) {
          best = c
          bl = l
          bi = k
        }
      }
    }
    if (best > 1e8) return
    const k = N.off[bl] + bi,
      hh = N.H[k],
      dx = x - N.X[k],
      dy = y - N.Y[k]
    this.link = bl
    this.linkS = clamp(bi * N.step[bl] + dx * Math.cos(hh) + dy * Math.sin(hh), 0, N.len[bl])
    this.linkE = -dx * Math.sin(hh) + dy * Math.cos(hh)
    this.linkH = wrap(hh - h)
  }
  /** For the road pieces: link and place, also while the visitor steers. */
  get onLink(): number {
    return this.T.cabFree ? this.link : this.T.mode[0] === RAIL ? this.T.path[1] : -1
  }
  get onS(): number {
    return this.T.cabFree ? this.linkS : this.T.s[0]
  }

  private free(dt: number): void {
    const T = this.T,
      N = this.net
    let v = T.cabV,
      h = T.cabH
    this.locate()
    this.door = Math.max(0, this.door - dt)
    let vt = 0,
      st = 0,
      acc = 2.2,
      brake = 4.5
    if (this.mode === DRIVE) {
      const busy = this.gas !== 0 || this.steer !== 0 || this.aiming
      this.idle = busy ? 0 : this.idle + dt
      if (this.idle > 30) {
        this.release()
        return
      }
      let g = this.gas,
        s = this.steer,
        ease = 0
      if (this.aiming) {
        const dx = this.aimX - T.cabX,
          dy = this.aimY - T.cabY,
          d = dist(dx, dy),
          a = wrap(Math.atan2(dy, dx) - h)
        if (d < 3.5) {
          g = 0
          s = 0
        } else if (Math.abs(a) > 2.5 && d < 11) {
          g = -1
          s = 0
        } else {
          g = clamp(d / 16, 0.3, 1)
          s = clamp(a * 1.3, -1, 1)
          ease = Math.abs(a) < 0.7 ? 0.75 : 0.2
        }
      }
      const over = this.overtake(v, s, g)
      vt = g > 0 ? POWER * g : g < 0 ? (v > 0.3 ? 0 : -3) : 0
      acc = g > 0 ? 4.2 * (1 - 0.6 * clamp(v / POWER, 0, 1)) : 1
      brake = g === 0 ? 1.8 : 7
      const auto = this.lane(v, over)
      st =
        s === 0
          ? Math.abs(v) > 0.2
            ? auto
            : 0
          : s * Math.min(STEER * (1 - 0.3 * clamp(Math.abs(v) / 9, 0, 1)), Math.atan((4.4 * BASE) / Math.max(1, v * v)))
      if (ease && s) st = st * (1 - ease * 0.6) + auto * ease * 0.6
      if (over > 0 && s > 0 && (this.linkE > over * 0.45 || this.linkH < -0.3)) st = auto // far enough over: from here the help holds the lane, however long the key is held
      // a short turn of the wheel costs no speed; who holds it wants round a corner
      this.held = Math.abs(s) > 0.4 ? this.held + dt : Math.max(0, this.held - 2 * dt)
      if (s && v > 1 && !over)
        vt = Math.min(
          vt,
          POWER - (POWER - 5.5) * Math.abs(s) * clamp(Math.abs(this.linkH) > 0.4 ? 1 : (this.held - 0.5) / 0.7, 0, 1),
        )
    } else {
      // back to the lane: along it, and if the nose stands wrong a short bit backwards with the wheel turned the other way
      this.backTime += dt
      const ahead = 4.5,
        q = this.pursuit(ahead),
        front = N.field.at(T.cabX + Math.cos(h) * 4.2, T.cabY + Math.sin(h) * 4.2)
      if (this.rev > 0) {
        this.rev -= dt
        vt = -1.6
        st = clamp(-q * 1.4, -STEER, STEER)
        if (N.field.at(T.cabX - Math.cos(h) * 3.2, T.cabY - Math.sin(h) * 3.2) < 0.5) this.rev = 0
        if (Math.abs(q) < 0.35) this.rev = 0
      } else {
        vt = 3.6 - 1.6 * Math.min(1, Math.abs(q))
        st = clamp(Math.atan((2 * BASE * Math.sin(clamp(q, -1.5, 1.5))) / ahead) * 1.25, -STEER, STEER)
        if ((front < 0.3 && Math.abs(q) > 0.5) || this.stuck > 2.2) {
          this.rev = 2.4
          this.stuck = 0
        }
      }
      if (this.join()) return
      if (Math.abs(v) < 0.1) this.stood += dt
      if (this.backTime > 16 || this.stood > 6) {
        const i = this.next()
        this.jumpTo = i
        this.jumpWait = 0
        this.mode = JUMP
        return
      } // no way found: change over softly
    }
    // the kerb: the nose turns away early, and straight towards it the car gets slow
    if (v > 0.3) {
      const f = N.field,
        r = 3 + v * 0.6,
        q = Math.min(
          0.35,
          1.25 / r,
        ) /* a little beside its own track, however far ahead it looks: a quick car would feel the kerb in the middle of its lane */,
        dl = f.at(T.cabX + Math.cos(h + q) * r, T.cabY + Math.sin(h + q) * r),
        dr = f.at(T.cabX + Math.cos(h - q) * r, T.cabY + Math.sin(h - q) * r),
        n = Math.min(dl, dr) + (this.mode === BACK ? 0.8 : 0)
      if (n < 0.5) st += clamp((dl - dr) * 0.3, -0.5, 0.5) * clamp((0.5 - n) * 2, 0, 1)
      if (n < 0) vt = Math.min(vt, 3.4)
      if (f.at(T.cabX + Math.cos(h) * r, T.cabY + Math.sin(h) * r) < 0.2) vt = Math.min(vt, 2.2)
    }
    vt = this.look(vt, v, h)
    st = clamp(st, -STEER, STEER)
    this.wheel += clamp(st - this.wheel, -1.9 * dt, 1.9 * dt)
    v = vt > v ? Math.min(vt, v + (v < 0 ? brake : acc) * dt) : Math.max(vt, v - (v > 0 ? brake : acc) * dt)
    const w = (v / BASE) * Math.tan(this.wheel)
    let nh = h + w * dt,
      nx = T.cabX + Math.cos(h + (w * dt) / 2) * v * dt,
      ny = T.cabY + Math.sin(h + (w * dt) / 2) * v * dt
    // walls: pushed back softly along the kerb
    let ok = true
    for (let k = 0; k < 4; k++) {
      let m = 1e9,
        mx = 0,
        my = 0
      for (let a = -1; a <= 1; a += 1)
        for (let b = -1; b <= 1; b += 2) {
          const cx = nx + Math.cos(nh) * L * a - Math.sin(nh) * W * b,
            cy = ny + Math.sin(nh) * L * a + Math.cos(nh) * W * b,
            d = N.field.at(cx, cy)
          if (d < m) {
            m = d
            mx = cx
            my = cy
          }
        }
      if (m >= 0.1) {
        ok = true
        break
      }
      ok = false
      const f = N.field,
        gx = f.at(mx + 0.5, my) - f.at(mx - 0.5, my),
        gy = f.at(mx, my + 0.5) - f.at(mx, my - 0.5),
        g = dist(gx, gy)
      if (g < 0.05) break
      const p = Math.min(0.12, 0.1 - m + 0.005)
      nx += (gx / g) * p
      ny += (gy / g) * p
      const arm = ((mx - nx) * gy) / g - ((my - ny) * gx) / g
      nh += clamp(arm * 0.012, -0.02, 0.02)
      v *= 0.94
      if (m > 0.06) ok = true
    }
    if (!ok || this.hits(nx, ny, nh, 0.06)) {
      // the turned or pushed place is not free: perhaps the straight way is, else stand
      v = 0
      this.stuck += dt
    } else {
      if (Math.abs(v) < 0.1 && this.mode === BACK) this.stuck += dt
      else this.stuck = Math.max(0, this.stuck - dt)
      T.cabX = nx
      T.cabY = ny
      T.cabH = wrap(nh)
    }
    T.cabV = v
    T.odo[0] += Math.abs(v * dt)
  }
  /** Gentle help while nobody turns the wheel: along the lane, a little towards its middle. */
  private held = 0
  private passing = false
  /** Metres to the left of its lane at which the help holds the car: that of the other direction while it overtakes, else 0. It begins when the visitor steers out behind a slower car, and ends when that one is a length behind, or when somebody comes and there is room to go back. */
  private overtake(v: number, s: number, g: number): number {
    const N = this.net,
      T = this.T,
      l = this.link
    if (l < 0 || N.kind[l] !== LANE || Math.abs(this.linkH) > 0.9 || g < 0 || v < 2) {
      this.passing = false
      return 0
    }
    const R = N.roads[N.edges[N.owner[l]].road].def,
      to = R.width / 2
    if (s < -0.2) this.passing = false
    let ahead = 1e9,
      beside = false,
      meets = 1e9
    for (let c = 1; c < T.n; c++)
      if (T.mode[c] === RAIL) {
        const dx = T.X[c] - T.cabX,
          dy = T.Y[c] - T.cabY
        if (dx * dx + dy * dy > 8100) continue
        if (T.path[c * 12 + 1] === l) {
          const d = T.s[c] - this.linkS,
            room = L + T.half[c]
          if (d > -room - 4.3 && d < room + 1.5) beside = true
          else if (d > 0) ahead = Math.min(ahead, d - room)
        } else if (Math.cos(T.H[c] - T.cabH) < -0.6) {
          const x = dx * Math.cos(T.cabH) + dy * Math.sin(T.cabH),
            y = dy * Math.cos(T.cabH) - dx * Math.sin(T.cabH)
          if (x > -2 && Math.abs(y + this.linkE - to) < 2.6)
            meets = Math.min(meets, (x - L - T.half[c]) / (v + T.v[c] + 0.1))
        }
      }
    const left = N.len[l] - this.linkS
    if (!this.passing) {
      if ((s > 0.2 || this.linkE > 1.2) && (beside || ahead < 24) && left > 14 && v > 3) this.passing = true
    } else if (
      (!beside && (ahead > 10 || (meets < 3 && ahead > 3) || left < 14)) ||
      (!beside && s <= 0 && (g === 0 || this.linkE < 0.2))
    )
      this.passing = false
    return this.passing ? to : 0
  }
  private lane(v: number, to = 0): number {
    return this.link < 0 || Math.abs(this.linkH) > 0.9
      ? 0
      : clamp(this.linkH * 0.9 - clamp(this.linkE - to, -2, 2) * 0.1, -0.4, 0.4) * (v < 0 ? -0.6 : 1)
  }
  /** Direction to a point d metres further on the lane, seen from the car. */
  private pursuit(d: number): number {
    const N = this.net,
      T = this.T
    let l = this.link,
      s = this.linkS + d
    if (l < 0) return 0
    while (s > N.len[l]) {
      const n = N.next[l]
      if (!n.length || this.shut(n[0])) {
        s = N.len[l]
        break
      }
      s -= N.len[l]
      l = n[0]
    }
    const k = N.off[l] + clamp(Math.round(s / N.step[l]), 0, N.cnt[l] - 1)
    return wrap(Math.atan2(N.Y[k] - T.cabY, N.X[k] - T.cabX) - T.cabH)
  }
  /** Slows down for everything that will be in the way within the next second or two. */
  private look(vt: number, v: number, h: number): number {
    const T = this.T,
      w = (v / BASE) * Math.tan(this.wheel),
      dir = Math.abs(v) > 0.15 ? Math.sign(v) : Math.sign(vt || 1),
      sp = Math.max(Math.abs(v), 1),
      reach = (sp * sp) / 7 + sp * 0.35 + 1.4,
      out = this.mode === DRIVE && Math.abs(this.wheel) > 0.015,
      fx = Math.cos(h) * dir,
      fy = Math.sin(h) * dir
    for (let d = 0.4; d < reach; d += 0.5) {
      const t = d / sp,
        a = h + w * t,
        x = T.cabX + Math.cos(h + (w * t) / 2) * d * dir,
        y = T.cabY + Math.sin(h + (w * t) / 2) * d * dir
      let hit = false,
        vl = 0
      if (d > 6 && this.net.field.at(x, y) < -0.4) break // beyond the kerb it will not go
      for (let c = 1; c < T.n && !hit; c++)
        if (T.mode[c] === RAIL || T.mode[c] === 3 /* on its way to the chargers */) {
          const m = T.v[c] * Math.min(t, 1.5),
            cx = T.X[c] + Math.cos(T.H[c]) * m,
            cy = T.Y[c] + Math.sin(T.H[c]) * m
          if (
            (cx - T.cabX) * fx + (cy - T.cabY) * fy > 0.3 &&
            boxesTouch(x, y, a, L + 0.15, W + 0.25, cx, cy, T.H[c], T.half[c] + 0.2, T.wide[c] + 0.1)
          ) {
            const k = Math.cos(T.H[c] - h) * dir
            if (this.mode === DRIVE && k > 0.5) {
              /* it drives on in front of us: only the difference counts, and while steering out it is late enough when nothing else helps */ const now =
                d - m - 0.5
              vl = T.v[c] * k
              const most = vl + Math.sqrt(2 * (out ? 5.5 : 3) * Math.max(0, now))
              vt = dir > 0 ? Math.min(vt, most) : vt
              if (now > 0.2) continue
            }
            hit = true
          }
        }
      if (!hit) hit = this.person(x, y, a, 0.75, fx, fy)
      if (hit) {
        const s = vl + Math.sqrt(Math.max(0, 2 * 3 * (d - 0.8)))
        return dir > 0 ? Math.min(vt, s) : Math.max(vt, -s)
      }
    }
    return vt
  }
  private person(x: number, y: number, h: number, m: number, fx = 0, fy = 0): boolean {
    const P = this.P,
      c = Math.cos(h),
      s = Math.sin(h)
    for (let k = 0; k < P.count; k++) {
      const dx = P.X[k] - x,
        dy = P.Y[k] - y
      if (
        ((fx === 0 && fy === 0) || (P.X[k] - this.T.cabX) * fx + (P.Y[k] - this.T.cabY) * fy > 0.3) &&
        Math.abs(dx * c + dy * s) < L + m &&
        Math.abs(-dx * s + dy * c) < W + m
      )
        return true
    }
    return false
  }
  private hits(x: number, y: number, h: number, m: number): boolean {
    const T = this.T
    for (let c = 1; c < T.n; c++)
      if (
        (T.mode[c] === RAIL || T.mode[c] === 3) &&
        boxesTouch(x, y, h, L + m, W + m, T.X[c], T.Y[c], T.H[c], T.half[c], T.wide[c])
      )
        return true
    return this.person(x, y, h, 0.28)
  }
  /** a loop nobody sees */ private shut(l: number): boolean {
    return this.net.kind[l] === LOOP && !this.net.open.has(l)
  }
  /** Is the car straight in a lane? Then it belongs to the traffic again. */
  private join(): boolean {
    const T = this.T,
      N = this.net,
      l = this.link
    if (
      l < 0 ||
      (N.kind[l] !== LANE && !N.open.has(l)) ||
      Math.abs(this.linkE) > 0.35 ||
      Math.abs(this.linkH) > 0.1 ||
      T.cabV < 0.5
    )
      return false
    const out = N.laneGate[l] & 2 ? N.next[l][0] : -1
    if (out >= 0 && this.shut(out) && this.linkS > N.len[l] - 30) return false
    if (!this.inner.has(l) && !this.round.has(l)) {
      this.jumpTo = this.next()
      this.jumpWait = 0
      this.mode = JUMP
      return true
    } // this street only leads out of the city
    if (!T.fits(0, l, this.linkS, 0.6)) return false
    const v = T.cabV
    T.cabFree = false
    this.offX = -this.linkE
    this.offH = -this.linkH
    T.cabSide = this.offX
    T.cabTurn = this.offH
    this.sideTurn = 0
    this.mode = TOUR
    const px = T.X[0],
      py = T.Y[0],
      ph = T.H[0]
    T.put(0, l, this.linkS)
    T.PX[0] = px
    T.PY[0] = py
    T.PH[0] = T.H[0] - wrap(T.H[0] - ph)
    T.v[0] = v
    T.a[0] = 0
    this.plan(this.next())
    return true
  }
  /** The company that comes next from here, by driving distance. */
  private nextStop(): number {
    let best = this.goal,
      bd = 1e9
    const l = this.link < 0 ? this.net.stops[this.order[0]].lane : this.link
    for (let i = 0; i < this.order.length; i++) {
      const S = this.net.stops[this.order[i]],
        d = this.R.find(l, this.linkS, S.lane, S.s)
      if (d > 12 && d < bd) {
        bd = d
        best = i
      }
    }
    return best
  }
}
