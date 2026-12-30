import { AXLE, LANE, LOOP, type Net } from './net.ts'
import { boxesTouch, clamp, wrap } from './geom.ts'
import type { Rng } from './rng.ts'

/** Cars on lanes. Number 0 is the cab. All state lies in typed arrays; a step makes no objects.
 *
 *  Before a junction or a zebra a car needs a permit. It gets everything at once (zebra before, way through, zebra behind, and room to stand
 *  after it) or nothing. So nobody ever waits inside a junction or on a zebra, and nobody holds one thing while waiting for another:
 *  that is what makes a standstill impossible. */
export const PATH = 12,
  CLAIMS = 6
/** how gladly cars take the roads that lead out of the city, next to the streets inside */ export const OUT = {
  share: 2,
}
export const RAIL = 0,
  FREE = 1,
  GONE = 2
const GAP = 1.9 // metres kept to the car in front when standing
const REAR = 7.5 // and this much more to the visitor's cab: there the camera behind it needs its place
export const KINDS = [
  // half length, half width, wish speed, pull
  { l: 2.15, w: 0.93, v: 16.4, a: 3.1 }, // cab
  { l: 2.1, w: 0.9, v: 15.8, a: 2.8 },
  { l: 2.1, w: 0.9, v: 16.2, a: 3 },
  { l: 2.1, w: 0.9, v: 15.4, a: 2.7 }, // the ordinary car, three drivers
  { l: 3.15, w: 1.1, v: 15.6, a: 2.7 }, // truck, always one with a name on it
  { l: 3.72, w: 1.09, v: 15.4, a: 2.4 },
  { l: 2.4, w: 0.96, v: 15.6, a: 2.8 },
  { l: 3.7, w: 1.1, v: 13, a: 2.3 },
  { l: 1.1, w: 0.8, v: 14.2, a: 2.9 }, // the rides, in the order of RIDES
]
/** the trucks with a name on them */ export const TRUCKS = [
  'water',
  'amazon',
  'nvidia',
  'microsoft',
  'hugging-face',
  'startup',
] as const
/** so many of each */ export const EACH = 2
/** the four rides: the coach that takes people to work, a car without a driver, the truck with money and the two founders who run behind it (therefore a little slower), the man on his scooter. Two of each at most. */ export const RIDES =
  ['shuttle', 'robotaxi', 'vc-money', 'scooter'] as const
/** metres the scooter keeps to the kerb side of its lane */ const KERB = 0.4,
  LORRY = 4
const LOOKS = [1, 2, 1, 3, 2, 1, 2, 3, 1, 3]

export class Traffic {
  readonly net: Net
  readonly n: number
  private rng: Rng
  time = 0
  readonly mode: Uint8Array
  readonly kind: Uint8Array
  readonly tint: Uint8Array
  /** 1 .. 6: this one is a truck of TRUCKS; 0: any car */ readonly truck: Uint8Array
  /** 1 .. 4: this one is a ride of RIDES */ readonly ride: Uint8Array
  /** which of the two alike */ readonly twin: Uint8Array
  private kerb: Float64Array
  readonly half: Float64Array
  readonly wide: Float64Array
  readonly wish: Float64Array
  readonly pull: Float64Array
  /** place of the car's middle on its link, speed, acceleration, metres driven */
  readonly s: Float64Array
  readonly v: Float64Array
  readonly a: Float64Array
  readonly odo: Float64Array
  /** path[i*PATH]: the link behind, +1 the present one, then the coming ones, -1 = not known yet */
  readonly path: Int32Array
  readonly ahead: Int32Array
  readonly behind: Int32Array
  readonly tail: Int32Array
  private lastOut: Int32Array
  // permits
  private gate: Int32Array
  private gateAt: Int32Array
  readonly stopOdo: Float64Array
  private nClaim: Int32Array
  private cConn: Int32Array
  private cTo: Int32Array
  private cRel: Float64Array
  private cZa: Int32Array
  private cZb: Int32Array
  private connUse: Int32Array
  private inbound: Float64Array
  private waiter: Int32Array
  private since: Float64Array
  private roomOk: Uint8Array
  readonly zCars: Int32Array
  readonly zPeople: Int32Array
  readonly zWant: Uint8Array
  readonly zCarWait: Float64Array
  // for the picture: pose now and one step before, road piece, and whether anybody can see it
  readonly X: Float64Array
  readonly Y: Float64Array
  readonly Z: Float64Array
  readonly H: Float64Array
  readonly PX: Float64Array
  readonly PY: Float64Array
  readonly PZ: Float64Array
  readonly PH: Float64Array
  /** slope of the car, nose up = + : all wheels stand on the road */ readonly N: Float64Array
  readonly PN: Float64Array
  readonly piece: Int16Array
  readonly seen: Uint8Array
  /** the visitor drives: the cab is an obstacle with a free pose */
  cabX = 0
  cabY = 0
  cabH = 0
  cabV = 0
  cabFree = false
  /** extra wishes of the tour: highest speed, and metres to the place where the cab must stand */
  cabLimit = 99
  cabStop = 1e9
  /** it pulls out from the roadside: gently */ cabSoft = false
  /** a car that is about to turn off its lane at guestAt with the speed guestV; and a lane that is closed from shutAt on because a car comes in there */
  guest = -1
  guestAt = 0
  guestV = 0
  shut = -1
  shutAt = 0
  /** room for the camera at a stop (room.ts): links nobody but the cab gets a permit for, and the place in a lane where all but the cab wait */ /** number of such places now */ halts = 0
  readonly barred: Uint8Array
  readonly halt: Float64Array
  /** green wave: the way through the next junction that is kept free for the cab, and since when */
  private wave = -1
  private waveAt = 0
  private waved = -1
  /** sideways place of the cab in its lane, + = right, and the turn that goes with it */
  cabSide = 0
  cabTurn = 0
  /** metres a car has pulled over to its edge for the visitor who comes towards it on its side */ readonly aside: Float64Array
  private nose: Float64Array
  private rel = new Float64Array(3)
  /** the car that hooted last, and when */ hoot = -1
  hootAt = -99
  // the cab on its tour has free passage: the city knows some seconds ahead where it will be
  /** the cab drives by itself and wants the way free */ express = false
  /** it leaves its stop at the earliest after so many seconds */ expressIn = 0
  /** earliest time in seconds until the cab reaches each zebra, 1e9 = not coming */ readonly zSoon: Float64Array
  /** somebody could still be on it then: the cab must be careful */ readonly zLate: Uint8Array
  /** how often that was so */ careful = 0
  /** ways through junctions that are kept free for it */ private kept: Uint8Array
  private keptFirst = -1
  private keptFor = 0
  /** cars right in front of it: they go on without waiting */ readonly escort: Uint8Array
  private zi = new Int32Array(24)
  private zd = new Float64Array(24)
  private zn = 0
  /** Shortest time for d metres when one pulls away from v as fast as possible. */
  private soonest(d: number, v: number): number {
    const a = 3.2,
      top = Math.max(v, this.wish[0]),
      up = (top * top - v * v) / (2 * a)
    return d <= 0 ? 0 : d < up ? (Math.sqrt(v * v + 2 * a * d) - v) / a : (top - v) / a + (d - up) / top
  }
  private clearWay(dt: number): void {
    const N = this.net
    this.zSoon.fill(1e9)
    this.kept.fill(0)
    this.escort.fill(0)
    this.zn = 0
    if (!this.express || this.mode[0] !== RAIL) return
    const v = this.v[0],
      h = this.half[0]
    let d = -this.s[0],
      first = -1
    for (let q = 1; q < PATH && d < 190; q++) {
      const l = this.path[q]
      if (l < 0) break
      const on = N.zebrasOn[l]
      for (let i = 0; i < on.length; i++) {
        const e = d + on[i].at,
          w = N.zebras[on[i].z].def.width / 2
        if (e < -h - w - 0.5) continue
        const t = e - h - w <= 0 ? 0 : this.expressIn + this.soonest(e - h - w, v)
        if (t < this.zSoon[on[i].z]) this.zSoon[on[i].z] = t
        if (this.zn < 24 && e - h - w > 0.3) {
          this.zi[this.zn] = on[i].z
          this.zd[this.zn++] = e - h - w
        }
      }
      if (N.junctionOf[l] >= 0 && N.toLane[l] >= 0 && this.expressIn + this.soonest(d - h, v) < 7.5) {
        if (first < 0) first = l
        this.kept[l] = 1
      }
      for (let c = this.tail[l]; c >= 0; c = this.ahead[c])
        if (c && d + this.s[c] > 0 && d + this.s[c] < 78) this.escort[c] = 1
      d += N.len[l]
    }
    // whoever is already past the line where the others wait for the camera goes first, or it stands in the picture
    if (this.halts)
      for (let l = 0; l < this.halt.length; l++)
        if (this.halt[l] < 1e8)
          for (let c = this.tail[l]; c >= 0; c = this.ahead[c])
            if (c && this.s[c] + this.half[c] > this.halt[l] + 0.5) this.escort[c] = 1
    // never for ever: if the cab cannot go on for another reason, the others drive for a while
    if (first !== this.keptFirst || v > 1) {
      this.keptFirst = first
      this.keptFor = 0
    } else this.keptFor += dt
    if (this.keptFor > 12) {
      this.kept.fill(0)
      if (this.keptFor > 17) this.keptFor = 0
    }
  }
  chooser: (last: number) => number = () => -1
  private at = new Float64Array(4)

  constructor(net: Net, cars: number, rng: Rng) {
    const n = (this.n = cars + 1),
      L = net.links,
      G = net.segStop.length,
      Zs = Math.max(1, net.zebras.length)
    this.net = net
    this.rng = rng
    const f = (k = n): Float64Array => new Float64Array(k),
      i = (k = n): Int32Array => new Int32Array(k)
    this.mode = new Uint8Array(n)
    this.kind = new Uint8Array(n)
    this.tint = new Uint8Array(n)
    this.truck = new Uint8Array(n)
    this.ride = new Uint8Array(n)
    this.twin = new Uint8Array(n)
    this.kerb = new Float64Array(n)
    this.half = f()
    this.wide = f()
    this.wish = f()
    this.pull = f()
    this.zSoon = f(Zs).fill(1e9)
    this.zLate = new Uint8Array(Zs)
    this.kept = new Uint8Array(L)
    this.escort = new Uint8Array(n)
    this.aside = new Float64Array(n)
    this.nose = new Float64Array(n)
    this.s = f()
    this.v = f()
    this.a = f()
    this.odo = f()
    this.path = i(n * PATH).fill(-1)
    this.ahead = i().fill(-1)
    this.behind = i().fill(-1)
    this.tail = i(L).fill(-1)
    this.lastOut = i(L).fill(-1)
    this.gate = i()
    this.gateAt = i()
    this.stopOdo = f()
    this.nClaim = i()
    this.cConn = i(n * CLAIMS)
    this.cTo = i(n * CLAIMS)
    this.cRel = f(n * CLAIMS)
    this.cZa = i(n * CLAIMS)
    this.cZb = i(n * CLAIMS)
    this.barred = new Uint8Array(L)
    this.halt = new Float64Array(L).fill(1e9)
    this.connUse = i(L)
    this.inbound = f(G)
    this.waiter = i(L).fill(-1)
    this.since = f()
    this.roomOk = new Uint8Array(n)
    this.zCars = i(Zs)
    this.zPeople = i(Zs)
    this.zWant = new Uint8Array(Zs)
    this.zCarWait = f(Zs)
    this.X = f()
    this.Y = f()
    this.Z = f()
    this.H = f()
    this.PX = f()
    this.PY = f()
    this.PZ = f()
    this.PH = f()
    this.N = f()
    this.PN = f()
    this.piece = new Int16Array(n).fill(-1)
    this.seen = new Uint8Array(n).fill(1)
    this.mode.fill(GONE)
    for (let c = 0; c < n; c++) {
      const k = c ? LOOKS[(c * 7 + rng.int(10)) % LOOKS.length] : 0,
        K = KINDS[k]
      this.kind[c] = k
      this.tint[c] = c ? rng.int(12) : 0
      this.half[c] = K.l
      this.wide[c] = K.w
      this.wish[c] = K.v * (c ? rng.range(0.9, 1.1) : 1)
      this.pull[c] = K.a
    }
  }
  /** Spreads the cars over the lanes, so many per metre everywhere. */
  scatter(): void {
    const N = this.net
    let total = 0
    for (let l = 0; l < N.links; l++) if (N.kind[l] === LANE) total += N.len[l]
    for (let c = 1; c < this.n; c++)
      for (let t = 0; t < 4000; t++) {
        let r = this.rng.next() * total,
          l = 0
        for (l = 0; l < N.links; l++)
          if (N.kind[l] === LANE) {
            r -= N.len[l]
            if (r < 0) break
          }
        if (this.fits(c, l, r + N.len[l], 3)) {
          this.put(c, l, r + N.len[l])
          break
        }
      }
  }
  /** Some of the cars become the trucks, as many of every name: the first the one nearest to x, y (where the ride begins), the others as far from each other as can be, so that every part of the city has one. As quick as the cars, so that nobody waits behind them. */
  trucks(x: number, y: number): void {
    const T = this,
      got: number[] = []
    if (this.n < 13) return // a nearly empty city (tests) stays as it is
    const stands = (c: number, L: (typeof KINDS)[number]): boolean => {
      const l = T.path[c * PATH + 1],
        s = T.s[c],
        h = T.half[c]
      T.lift(c, GONE)
      T.half[c] = L.l
      const ok = T.fits(c, l, s, 3)
      if (!ok) T.half[c] = h
      T.put(c, l, s)
      return ok
    }
    const place = (L: (typeof KINDS)[number], first: boolean, twin: number): number => {
        const all: [number, number][] = []
        for (let c = 1; c < T.n; c++)
          if (T.mode[c] === RAIL && !T.truck[c] && !T.ride[c]) {
            let d = !first ? 1e9 : -Math.abs(Math.hypot(T.X[c] - x, T.Y[c] - y) - 45)
            if (!first && twin >= 0) d = Math.min(d, Math.hypot(T.X[c] - T.X[twin], T.Y[c] - T.Y[twin]) / 3)
            for (const o of got) d = Math.min(d, Math.hypot(T.X[c] - T.X[o], T.Y[c] - T.Y[o]))
            all.push([d, c])
          }
        all.sort((a, b) => b[0] - a[0] || a[1] - b[1])
        const f = all.find(q => stands(q[1], L))
        if (!f) return -1
        const c = f[1]
        got.push(c)
        T.kind[c] = KINDS.indexOf(L)
        T.half[c] = L.l
        T.wide[c] = L.w
        T.wish[c] = L.v
        T.pull[c] = L.a
        return c
      },
      N = TRUCKS.length
    for (let k = 0; k < N * EACH; k++) {
      const c = place(KINDS[LORRY], !k, -1)
      if (c < 0) return
      T.truck[c] = (k % N) + 1
    }
    if (this.n < 40) return // few cars: no place for what is special
    got.length = 0
    const one: number[] = []
    for (let k = 0; k < RIDES.length * 2; k++) {
      const r = (k + 2) % RIDES.length /* the money first: near the start of the ride */,
        c = place(KINDS[LORRY + 1 + r], !k, one[r] ?? -1)
      if (c < 0) continue
      T.ride[c] = r + 1
      T.twin[c] = k >= RIDES.length ? 1 : 0
      one[r] ??= c
      if (r === 3) T.kerb[c] = KERB
    }
  }
  /** Can car c stand here: inside one stretch, with space before and behind? */
  fits(c: number, l: number, s: number, space: number): boolean {
    const N = this.net,
      h = this.half[c]
    if (N.kind[l] !== LANE) return false
    let k = N.seg0[l],
      ok = false
    for (const e = k + N.segN[l]; k < e; k++)
      if (s - h >= N.segStart[k] && s + h <= N.segStop[k] - 0.1) {
        ok = true
        break
      }
    if (!ok) return false
    for (let o = this.tail[l]; o >= 0; o = this.ahead[o]) {
      const d = this.s[o] - s,
        need = h + this.half[o] + (d > 0 ? space : space + (this.v[o] * this.v[o]) / 6)
      if (Math.abs(d) < need) return false
    }
    // somebody already has the permit for this place
    if (this.inbound[k] > 0 && s - h - N.segStart[k] < this.inbound[k] + space) return false
    return true
  }
  put(c: number, l: number, s: number): void {
    const N = this.net,
      p = c * PATH
    this.path.fill(-1, p, p + PATH)
    this.path[p + 1] = l
    this.s[c] = s
    this.mode[c] = RAIL
    this.nClaim[c] = 0
    let front = -1,
      back = this.tail[l]
    if (back >= 0 && this.s[back] < s) {
      front = back
      back = -1
      while (front >= 0 && this.s[front] < s) {
        back = front
        front = this.ahead[front]
      }
    } else {
      front = back
      back = -1
    }
    this.ahead[c] = front
    this.behind[c] = back
    if (front >= 0) this.behind[front] = c
    if (back >= 0) this.ahead[back] = c
    else this.tail[l] = c
    let k = N.seg0[l]
    while (k < N.seg0[l] + N.segN[l] - 1 && s + this.half[c] > N.segStop[k] + 0.05) k++
    this.gate[c] = k
    this.gateAt[c] = 1
    this.stopOdo[c] = this.odo[c] + N.segStop[k] - s
    this.since[c] = 0
    this.pose(c)
    this.PX[c] = this.X[c]
    this.PY[c] = this.Y[c]
    this.PZ[c] = this.Z[c]
    this.PH[c] = this.H[c]
    this.PN[c] = this.N[c]
    this.piece[c] = this.pieceOf(l, s)
  }
  /** Makes room for the cab at this place, while nobody sees it: whoever stands there or is about to drive in goes on somewhere else, far away. */
  clear(l: number, s: number, x: number, y: number): boolean {
    const N = this.net
    for (let c = 1; c < this.n && !this.fits(0, l, s, 2); c++) {
      if (this.mode[c] !== RAIL || c === this.guest || (this.X[c] - x) ** 2 + (this.Y[c] - y) ** 2 > 3600) continue
      let on = false
      for (let k = 1; k < PATH; k++) if (this.path[c * PATH + k] === l) on = true
      if (!on) continue
      for (let t = 0; t < 400; t++) {
        const q = this.rng.int(N.links),
          m = N.len[q] * (0.2 + 0.6 * this.rng.next())
        if (N.kind[q] !== LANE || !this.fits(c, q, m, 3)) continue
        const o = N.off[q] + Math.round(m / N.step[q])
        if ((N.X[o] - x) ** 2 + (N.Y[o] - y) ** 2 < 6400) continue
        this.lift(c, GONE)
        this.put(c, q, m)
        break
      }
    }
    return this.fits(0, l, s, 2)
  }
  /** Takes a car off its lane and gives back all permits. */
  lift(c: number, mode: number): void {
    const l = this.path[c * PATH + 1],
      a = this.ahead[c],
      b = this.behind[c]
    if (a >= 0) this.behind[a] = b
    if (b >= 0) this.ahead[b] = a
    else if (this.tail[l] === c) this.tail[l] = a >= 0 ? a : -1
    for (let k = 0; k < this.lastOut.length; k++) if (this.lastOut[k] === c) this.lastOut[k] = -1
    for (let k = 0; k < this.waiter.length; k++) if (this.waiter[k] === c) this.waiter[k] = -1
    while (this.nClaim[c] > 0) this.release(c)
    this.ahead[c] = this.behind[c] = -1
    this.mode[c] = mode
  }
  pieceOf(l: number, s: number): number {
    const N = this.net
    return N.PC[N.off[l] + clamp(Math.round(s / N.step[l]), 0, N.cnt[l] - 1)]
  }

  private release(c: number): void {
    const o = c * CLAIMS,
      g = this.cConn[o]
    if (g >= 0) this.connUse[g]--
    if (this.cZa[o] >= 0) this.zCars[this.cZa[o]]--
    if (this.cZb[o] >= 0) this.zCars[this.cZb[o]]--
    if (this.cTo[o] >= 0) {
      this.inbound[this.cTo[o]] -= 2 * this.half[c] + GAP
      if (this.inbound[this.cTo[o]] < 0.01) this.inbound[this.cTo[o]] = 0
    }
    const m = --this.nClaim[c]
    for (let k = o; k < o + m; k++) {
      this.cConn[k] = this.cConn[k + 1]
      this.cTo[k] = this.cTo[k + 1]
      this.cRel[k] = this.cRel[k + 1]
      this.cZa[k] = this.cZa[k + 1]
      this.cZb[k] = this.cZb[k + 1]
    }
  }
  private zebraFree(z: number, c: number): boolean {
    if (z < 0 || (!c && this.express)) return true // the cab: people keep out of its way, see zLate
    if (
      this.zPeople[z] > 0 ||
      (c && this.zWant[z] && !this.escort[c])
    ) // those who only wish to cross let the cab go first
    {
      if (this.zCarWait[z] === 0) this.zCarWait[z] = this.time
      return false
    }
    return true
  }
  /** Free metres of a stretch behind its last car, without what is promised to others. */
  private room(t: number): number {
    const N = this.net,
      l = N.segLane[t],
      a = N.segStart[t]
    let f = N.segStop[t] - a
    for (let c = this.tail[l]; c >= 0; c = this.ahead[c]) {
      const r = this.s[c] - this.half[c]
      if (r >= a - 0.05) {
        f = Math.min(f, r - a - (c ? 0 : REAR))
        break
      }
    }
    return f - this.inbound[t]
  }
  private permit(c: number): boolean {
    const N = this.net,
      p = c * PATH,
      need = 2 * this.half[c] + GAP,
      first = this.gate[c]
    let g = first,
      q = this.gateAt[c],
      n = 0
    // in the order of the queue: nobody gets a permit before the car in front of him has it
    let f = this.ahead[c]
    for (let k = 2; f < 0 && k <= q; k++) {
      f = this.tail[this.path[p + k]]
      if (f === c) f = -1
    }
    if (f >= 0 && this.gate[f] === first) return false
    this.roomOk[c] = 1
    for (;;) {
      const kind = N.gateKind[g],
        via = this.path[p + q + 1],
        to = this.path[p + q + 2]
      let t = g + 1
      if (kind) {
        if (q + 2 >= PATH || via < 0 || to < 0) {
          this.roomOk[c] = 0
          return false
        }
        t = N.seg0[to]
      }
      if (kind === 2) {
        n++
        break
      }
      if (this.nClaim[c] + n >= CLAIMS) return false
      if (c && kind && (this.barred[via] || this.barred[to]) && this.after(c, to, -1)) {
        this.roomOk[c] = 0
        return false
      }
      const free = this.room(t),
        size = N.segStop[t] - N.segStart[t],
        fits = size >= need
      if (fits ? free < need : free < size - 0.1) {
        this.roomOk[c] = 0
        return false
      }
      if (kind === 1) {
        const J = N.junctions[N.junctionOf[via]],
          m = J.conns.length,
          me = N.connLocal[via],
          lane = N.segLane[g]
        for (let k = 0; k < m; k++) if (this.connUse[J.conns[k]] > 0 && J.clash[me * m + k]) return false
        if (c && !this.escort[c])
          for (let k = 0; k < m; k++)
            if (this.kept[J.conns[k]] && J.clash[me * m + k] && N.fromLane[J.conns[k]] !== lane) return false
        const w0 =
          this.express ||
          this
            .cabFree /* what was kept free for the cab before the visitor took the wheel: else that crossing stays shut as long as he drives */
            ? -1
            : this.wave
        if (
          c &&
          w0 >= 0 &&
          N.junctionOf[w0] === N.junctionOf[via] &&
          J.clash[me * m + N.connLocal[w0]] &&
          N.fromLane[w0] !== lane
        )
          return false
        if (c && !this.escort[c])
          for (let k = 0; k < m; k++) {
            // whoever waits longer goes first
            const f = N.fromLane[J.conns[k]],
              w = this.waiter[f]
            if (f === lane || w < 0 || w === c || (!this.roomOk[w] && N.toLane[J.conns[k]] !== to)) continue
            const o = this.path[w * PATH + this.gateAt[w] + 1]
            if (
              o === J.conns[k] &&
              J.clash[me * m + k] &&
              this.since[w] > 0 &&
              (this.since[c] === 0 || this.since[w] < this.since[c] || (this.since[w] === this.since[c] && w < c))
            )
              return false
          }
        if (this.cabFree && this.cabNear(via, to)) return false
        const za = this.zebraFree(N.gateZebra[g], c),
          zb = this.zebraFree(N.exitZebra[to], c)
        if (!za || !zb) return false
      } else if (!this.zebraFree(N.gateZebra[g], c)) return false
      n++
      if (fits) break
      g = t
      if (kind) q += 2
    }
    // granted: take all of it
    g = first
    q = this.gateAt[c]
    for (let k = 0; k < n; k++) {
      const kind = N.gateKind[g],
        lane = N.segLane[g],
        via = this.path[p + q + 1],
        to = this.path[p + q + 2],
        t = kind ? N.seg0[to] : g + 1
      const base = kind ? N.len[lane] - N.segStop[g] + N.len[via] : -N.segStop[g]
      if (kind < 2) {
        const o = c * CLAIMS + this.nClaim[c]++
        this.cConn[o] = kind ? via : -1
        if (kind) this.connUse[via]++
        const za = N.gateZebra[g],
          zb = kind ? N.exitZebra[to] : -1
        this.cZa[o] = za
        this.cZb[o] = zb
        if (za >= 0) {
          this.zCars[za]++
          this.zCarWait[za] = 0
        }
        if (zb >= 0) {
          this.zCars[zb]++
          this.zCarWait[zb] = 0
        }
        this.cTo[o] = t
        this.inbound[t] += need
        this.cRel[o] = this.stopOdo[c] + base + N.segStart[t] + this.half[c]
      }
      if (this.waiter[lane] === c) this.waiter[lane] = -1
      this.stopOdo[c] += base + N.segStop[t]
      g = t
      if (kind) q += 2
    }
    this.gate[c] = g
    this.gateAt[c] = q
    this.since[c] = 0
    return true
  }
  /** Keeps the way of the cab through its next junction free of new crossing cars, but only while there is room behind it and never for long. */
  private keepWave(line: number): void {
    const N = this.net,
      g = this.gate[0],
      q = this.gateAt[0]
    this.wave = -1
    if (N.gateKind[g] !== 1 || q + 2 >= PATH || line > this.v[0] * 5 + 12 || this.cabStop < line) return
    const via = this.path[q + 1],
      to = this.path[q + 2]
    if (via < 0 || to < 0) return
    if (via !== this.waved) {
      this.waved = via
      this.waveAt = this.time
    }
    if (this.time - this.waveAt < 14 && this.room(N.seg0[to]) >= 2 * this.half[0] + GAP) this.wave = via
  }
  /** Is the visitor's car in the way of a turn? */
  private cabNear(via: number, to: number): boolean {
    const N = this.net
    for (let k = N.off[via], e = k + N.cnt[via]; k < e; k += 2) {
      const x = N.X[k] - this.cabX,
        y = N.Y[k] - this.cabY
      if (x * x + y * y < 14) return true
    }
    for (let k = N.off[to], e = k + Math.min(N.cnt[to], 24); k < e; k += 2) {
      const x = N.X[k] - this.cabX,
        y = N.Y[k] - this.cabY
      if (x * x + y * y < 7) return true
    }
    return false
  }
  /** Point of the car's path, d metres before (+) or behind (-) its middle; result in this.at: x, y, z, heading */
  private point(c: number, d: number): void {
    const N = this.net,
      p = c * PATH
    let q = 1,
      l = this.path[p + 1],
      s = this.s[c] + d
    if (s < 0) {
      const b = this.path[p]
      if (b >= 0) {
        l = b
        s += N.len[b]
      } else s = 0
    }
    while (s > N.len[l]) {
      const m = q + 1 < PATH ? this.path[p + q + 1] : -1
      if (m < 0) {
        s = N.len[l]
        break
      }
      s -= N.len[l]
      l = m
      q++
    }
    const f = s / N.step[l],
      i = Math.min(N.cnt[l] - 2, f | 0),
      t = f - i,
      o = N.off[l] + i,
      A = this.at
    A[0] = N.X[o] + (N.X[o + 1] - N.X[o]) * t
    A[1] = N.Y[o] + (N.Y[o + 1] - N.Y[o]) * t
    A[2] = N.Z[o] + (N.Z[o + 1] - N.Z[o]) * t
    A[3] = N.H[o] + (N.H[o + 1] - N.H[o]) * t
  }
  pose(c: number): void {
    const A = this.at
    let x = 0,
      y = 0,
      fx = 0,
      fy = 0
    if (c) {
      this.point(c, -AXLE)
      x = A[0]
      y = A[1]
      this.point(c, AXLE)
      fx = A[0]
      fy = A[1]
    } else
      for (let k = -2; k < 3; k++) {
        /* the visitor sits in it: where a bend begins it does not begin to turn at once, but over two metres */ const w =
          (3 - Math.abs(k)) / 9
        this.point(0, k * 0.75 - AXLE)
        x += A[0] * w
        y += A[1] * w
        this.point(0, k * 0.75 + AXLE)
        fx += A[0] * w
        fy += A[1] * w
      }
    let h = Math.atan2(fy - y, fx - x),
      mx = (fx + x) / 2,
      my = (fy + y) / 2
    if (c === 0 && (this.cabSide !== 0 || this.cabTurn !== 0)) {
      mx += Math.sin(h) * this.cabSide
      my -= Math.cos(h) * this.cabSide
      h += this.cabTurn
    } else if (c && this.aside[c] + this.kerb[c] > 0) {
      const e = Math.max(this.aside[c], this.kerb[c])
      mx += Math.sin(h) * e
      my -= Math.cos(h) * e
    }
    this.X[c] = mx
    this.Y[c] = my
    this.H[c] = h
    this.stand(c)
  }
  /** Height and slope from the two axles. */
  stand(c: number): void {
    const N = this.net
    if (!N.raised.length) return
    const L = this.half[c] * 0.6,
      cx = Math.cos(this.H[c]),
      cy = Math.sin(this.H[c])
    let n = 0
    for (let k = 0; k < 3; k++) {
      const d = L * Math.cos(n),
        a = N.height(this.X[c] - cx * d, this.Y[c] - cy * d),
        b = N.height(this.X[c] + cx * d, this.Y[c] + cy * d)
      this.Z[c] = (a + b) / 2
      if (a === 0 && b === 0) {
        n = 0
        break
      }
      n = Math.atan2(b - a, 2 * d)
    }
    this.N[c] = n
  }
  /** The place d metres further on the known way of a car: x, y, z, heading. */
  onWay(c: number, d: number, out: Float64Array): void {
    this.point(c, d)
    out.set(this.at)
  }
  /** Metres from the middle of the car to a place on its known path, or -1 */
  distanceTo(c: number, link: number, s: number): number {
    const N = this.net,
      p = c * PATH
    let d = -this.s[c]
    for (let q = 1; q < PATH; q++) {
      const l = this.path[p + q]
      if (l < 0) return -1
      if (l === link && d + s >= -0.6) return Math.max(0, d + s)
      d += N.len[l]
    }
    return -1
  }
  /** Forgets the planned way behind the last permit. */
  forget(c: number): void {
    this.path.fill(-1, c * PATH + this.gateAt[c] + 1, (c + 1) * PATH)
  }
  /** Last known link of the path. */
  last(c: number): number {
    let q = 1
    const p = c * PATH
    while (q + 1 < PATH && this.path[p + q + 1] >= 0) q++
    return this.path[p + q]
  }

  private plan(c: number): void {
    const N = this.net,
      p = c * PATH
    for (let q = 2; q < PATH; q++)
      if (this.path[p + q] < 0) {
        const l = this.path[p + q - 1],
          o = N.next[l]
        let k = -1
        if (c === 0) k = this.chooser(l)
        if (k < 0) {
          // by chance, but seldom out of the city, and not into a full street
          let sum = 0
          for (let i = 0; i < o.length; i++) sum += this.weight(o[i], c)
          let r = this.rng.next() * sum
          k = o[o.length - 1]
          for (let i = 0; i < o.length; i++) {
            r -= this.weight(o[i], c)
            if (r < 0) {
              k = o[i]
              break
            }
          }
        }
        this.path[p + q] = k
      }
  }
  private weight(l: number, d: number): number {
    const N = this.net,
      t = N.toLane[l]
    if (t < 0) return 1
    if (
      (this.truck[d] || this.ride[d]) &&
      this.tail[t] >= 0 &&
      this.truck[this.tail[t]] === this.truck[d] &&
      this.ride[this.tail[t]] === this.ride[d]
    )
      return 0.01 // not behind its twin
    let k = 0
    for (let c = this.tail[t]; c >= 0; c = this.ahead[c]) k++
    return (N.laneGate[t] & 2 ? OUT.share : 1) * Math.max(0.05, 1 - (k * 9) / N.len[t])
  }
  /** Highest speed from which one can still stop within g metres behind something that drives vl. */
  private safe(g: number, vl: number, b: number): number {
    return g <= 0 ? 0 : Math.sqrt(b * b * 0.25 + vl * vl + 2 * b * g) - b * 0.5
  }

  step(dt: number): void {
    this.time += dt
    this.clearWay(dt)
    if (this.time > this.sorted) {
      this.sorted = this.time + 0.8
      this.apart()
    }
    for (let z = 0; z < this.zCarWait.length; z++)
      if (this.zCarWait[z] > 0 && this.time - this.zCarWait[z] > 25) this.zCarWait[z] = 0
    for (let c = 0; c < this.n; c++) if (this.mode[c] === RAIL) this.drive(c, dt)
  }
  private sorted = 0
  /** the one that drives next before c within 60 m, or -1 */ private leader(c: number): number {
    const N = this.net,
      p = c * PATH
    let e = this.ahead[c],
      d = -this.s[c]
    for (let q = 1; e < 0 && q < 4; q++) {
      const l = this.path[p + q]
      if (l < 0) return -1
      d += N.len[l]
      if (d > 60) return -1
      const n = this.path[p + q + 1]
      if (n >= 0) e = this.tail[n]
    }
    return e
  }
  /** Two trucks with the same name never stay one behind the other: while nobody sees them, one changes its name with another. */
  private apart(): void {
    const K = this.truck
    for (let c = 1; c < this.n; c++) {
      if (!K[c] || this.mode[c] !== RAIL || this.seen[c]) continue
      const e = this.leader(c)
      if (e < 0 || K[e] !== K[c]) continue
      for (let o = 1; o < this.n; o++)
        if (K[o] && K[o] !== K[c] && !this.seen[o] && this.mode[o] === RAIL) {
          const f = this.leader(o)
          if (f >= 0 && K[f] === K[c]) continue
          const k = K[c]
          K[c] = K[o]
          K[o] = k
          break
        }
    }
  }
  /** Would this car come to a place in lane l only after the cab, or on another way? Whoever drives before the cab must go on, or the cab would wait behind it for ever. */
  private after(c: number, l: number, s: number): boolean {
    const q = this.path
    if (this.mode[0] !== RAIL) return true
    if (q[1] === l) return this.path[c * PATH + 1] !== l || s < this.s[0]
    for (let k = 2; k < 9; k++) if (q[k] === l) return false
    return true
  }
  /** The visitor's car seen from this one: metres ahead, metres to the left, cosine between the two directions. */
  private see(c: number): Float64Array {
    const o = this.rel,
      a = Math.cos(this.H[c]),
      b = Math.sin(this.H[c]),
      dx = this.cabX - this.X[c],
      dy = this.cabY - this.Y[c]
    o[0] = dx * a + dy * b
    o[1] = dy * a - dx * b
    o[2] = Math.cos(this.cabH - this.H[c])
    return o
  }
  /** Manners towards the visitor at the wheel: nobody is so quick that he could not be overtaken, whoever is being overtaken gets a little slower, whoever is met on his own side brakes early, pulls over, hoots, and gives way at last. Gives the highest speed. */
  private manners(c: number, dt: number): number {
    const q = this.see(c),
      x = q[0],
      y = q[1],
      k = q[2]
    let top = 99,
      room = 0
    if (x * x + y * y > 9000) {
      this.aside[c] = Math.max(0, this.aside[c] - dt * 0.6)
      this.nose[c] = 0
      return 99
    }
    if (k > 0.5) {
      top = 10
      if (Math.abs(y) > 1.4 && Math.abs(y) < 6 && x > -9 && x < 16) top = 8.5
    } else if (k < -0.5 && x > 0 && x < 80 && Math.abs(y) < 2.4 + Math.min(1, x / 40) && this.cabV > -1) {
      room = 1
      top = Math.max(x < 14 ? 0 : 2.5, (x - 16) * 0.22)
      if (this.cabV > 2 && x < 45 && this.time - this.hootAt > 4) {
        this.hoot = c
        this.hootAt = this.time
      }
      if (x < 11 && this.v[c] < 0.2 && Math.abs(this.cabV) < 1.5) this.nose[c] += dt
    }
    if (!room || x > 13) this.nose[c] = 0
    if (this.nose[c] > 3) {
      // nobody stands nose to nose for ever: this one backs away, as far as there is room behind it
      const N = this.net,
        l = this.path[c * PATH + 1],
        g = this.gate[c],
        b = this.behind[c],
        s = this.s[c],
        h = this.half[c],
        from = this.gateAt[c] === 1 ? N.segStart[g] : 1e9,
        free = Math.min(s - h - from, b >= 0 ? s - h - this.s[b] - this.half[b] - 1 : s - h),
        d = Math.min(2.2 * dt, free)
      if (d > 0 && N.kind[l] === LANE) {
        this.s[c] -= d
        this.odo[c] -= d
      }
      top = 0
    }
    const N = this.net,
      l = this.path[c * PATH + 1],
      w = N.kind[l] === LANE ? N.roads[N.edges[N.owner[l]].road].def.width / 4 - this.wide[c] - 0.25 : 0,
      to =
        room && N.len[l] - this.s[c] > 25 && this.s[c] > 6
          ? clamp(w, 0, 0.9)
          : 0 /* never at a crossing, where others pass close by */,
      o = this.aside[c]
    this.aside[c] =
      o +
      clamp(
        to - o,
        x > -7 && x < 7 && Math.abs(y) < 3.4 ? 0 : -Math.min(0.6, this.v[c] * 0.16 + 0.05) * dt,
        Math.min(0.8, this.v[c] * 0.16) * dt,
      )
    return top
  }
  private drive(c: number, dt: number): void {
    const top = c && this.cabFree ? this.manners(c, dt) : 99,
      N = this.net,
      p = c * PATH,
      path = this.path
    let l = path[p + 1]
    if (path[p + PATH - 3] < 0) this.plan(c)
    const v = this.v[c],
      h = this.half[c],
      s = this.s[c],
      cab = c === 0,
      fast = cab || this.escort[c] === 1,
      b = cab ? 2.3 : 2.5,
      V = fast ? N.C : N.V,
      wish = fast && !cab ? Math.max(17, this.wish[c]) : this.wish[c]
    // permits, asked for so early that nobody has to brake for nothing
    const look = (v * v) / (2 * b) + v * (cab ? 1.9 : 0.9) + 4
    let line = this.stopOdo[c] - this.odo[c] - h
    if (cab) this.keepWave(line)
    for (let k = 0; k < 3 && line < look; k++) {
      if (!this.permit(c)) {
        const lane = N.segLane[this.gate[c]]
        if (this.since[c] === 0 && line < 14 && this.gateAt[c] === 1) {
          this.since[c] = this.time
          this.waiter[lane] = c
        }
        if (this.since[c] > 0 && this.time - this.since[c] > 6 && this.roomOk[c]) {
          // after a while people let a car go first
          const g = this.gate[c],
            to = path[p + this.gateAt[c] + 2],
            za = N.gateZebra[g],
            zb = N.gateKind[g] === 1 && to >= 0 ? N.exitZebra[to] : -1
          if (za >= 0) this.zCarWait[za] = this.time - 4.1
          if (zb >= 0) this.zCarWait[zb] = this.time - 4.1
        }
        break
      }
      line = this.stopOdo[c] - this.odo[c] - h
    }
    // bends: the table already brakes inside a link, here the starts of the coming links
    let i = N.off[l] + Math.min(N.cnt[l] - 1, Math.round((cab ? s + v * 0.42 : s) / N.step[l])),
      w = cab ? Math.min(wish, this.cabLimit) : Math.min(wish, top),
      vt = Math.min(w, V[i]),
      d = N.len[l] - s - (cab ? v * 0.42 : 0)
    for (let q = 2; q < PATH && d < 60; q++) {
      const m = path[p + q]
      if (m < 0) break
      const e = V[N.off[m]]
      vt = Math.min(vt, Math.sqrt(Math.max(0, e * e + 2 * (cab ? 2 : b * 0.8) * d)))
      d += N.len[m]
    }
    // whoever drives in front
    let gap = 1e9,
      vl = 0
    const f = this.ahead[c]
    if (f >= 0) {
      gap = this.s[f] - s - h - this.half[f]
      if (f === 0 && gap > GAP) gap = Math.max(GAP, gap - REAR)
      vl = this.v[f]
    } else {
      const o = this.lastOut[l]
      if (o >= 0 && path[o * PATH] === l && this.s[o] - this.half[o] < 3) {
        gap = N.len[l] - s + this.s[o] - h - this.half[o]
        vl = this.v[o]
      }
      d = N.len[l] - s
      for (let q = 2; q < PATH && d < 60; q++) {
        const m = path[p + q]
        if (m < 0) break
        const t = this.tail[m]
        if (t >= 0 && t !== c) {
          let g = d + this.s[t] - h - this.half[t]
          if (t === 0 && g > GAP) g = Math.max(GAP, g - REAR)
          if (g < gap) {
            gap = g
            vl = this.v[t]
          }
          break
        }
        d += N.len[m]
      }
    }
    if (this.cabFree) {
      const g = this.cabGap(c, Math.min(26, look))
      if (g < gap) {
        gap = g
        vl = Math.max(0, this.cabV * Math.cos(this.cabH - this.H[c]))
      }
    }
    if (c === this.guest) {
      const g = this.guestAt - s
      vt = Math.min(
        vt,
        this.guestV > 0 ? Math.sqrt(this.guestV * this.guestV + 2 * 1.3 * Math.max(0, g)) : this.safe(g, 0, b),
      )
    }
    if (this.shut >= 0) {
      const g =
        l === this.shut
          ? this.shutAt - s - h
          : path[p + 2] === this.shut
            ? N.len[l] - s + this.shutAt - h
            : path[p + 3] === this.shut && path[p + 2] >= 0
              ? N.len[l] - s + N.len[path[p + 2]] + this.shutAt - h
              : -99
      if (g > -1.5 && g < gap) {
        gap = Math.max(0, g) + GAP
        vl = 0
      }
    }
    if (c && this.halts) {
      let g = this.halt[l] < 1e8 && this.after(c, l, s) ? this.halt[l] - s - h : 1e9
      for (let q = 2, d = N.len[l] - s; q < PATH && d < 45; q++) {
        const m = path[p + q]
        if (m < 0) break
        if (this.halt[m] < 1e8 && this.after(c, m, -1)) g = Math.min(g, d + this.halt[m] - h)
        d += N.len[m]
      }
      /* too late to stop: drive through */ if (g < gap && g > (v * v) / 7 - 0.4) {
        gap = g + GAP - 0.6
        vl = 0
      }
    }
    if (gap < 70) vt = Math.min(vt, this.safe(gap - GAP + 0.3, vl, b))
    if (line < look + 2) vt = Math.min(vt, this.safe(line, 0, b))
    if (cab && this.cabStop < 60) vt = Math.min(vt, this.safe(this.cabStop, 0, 1.5))
    if (cab && this.express)
      for (let k = 0; k < this.zn; k++)
        if (this.zLate[this.zi[k]] && this.zd[k] < 70) {
          vt = Math.min(vt, this.safe(this.zd[k] - 1.2, 0, 3))
          this.careful++
        }
    // soft pedal, hard only in need
    let a = this.a[c]
    const want = clamp(
      (vt - v) / (cab ? 0.25 : 0.35),
      -7,
      (cab && this.cabSoft ? 1.9 : fast ? 3.1 : this.pull[c]) * (1 - Math.pow(Math.min(1, v / wish), 4) * 0.85),
    )
    a =
      want > a
        ? Math.min(want, a + (cab ? 4 : 4.5) * dt)
        : Math.max(want, a - (want < (cab ? -3.6 : -2.8) ? 60 : cab ? 9 : 9) * dt)
    let u = v + a * dt
    if (u < 0 || (vt < 0.05 && u < 0.12)) {
      u = 0
      a = 0
    }
    let ds = u * dt
    const max = Math.min(gap - 0.5, line + 0.02)
    if (ds > max) {
      ds = Math.max(0, max)
      u = ds / dt
      a = 0
    }
    if (this.cabFree && ds > 0 && this.wouldHitCab(c, ds)) {
      ds = 0
      u = 0
      a = 0
    }
    this.v[c] = u
    this.a[c] = a
    this.s[c] = s + ds
    this.odo[c] += ds
    while (this.s[c] >= N.len[l]) {
      this.s[c] -= N.len[l]
      const m = path[p + 2],
        b2 = this.behind[c]
      if (b2 >= 0) this.ahead[b2] = -1
      if (this.tail[l] === c) this.tail[l] = -1
      this.lastOut[l] = c
      for (let q = 0; q < PATH - 1; q++) path[p + q] = path[p + q + 1]
      path[p + PATH - 1] = -1
      this.gateAt[c]--
      const t = this.tail[m]
      this.ahead[c] = t
      this.behind[c] = -1
      if (t >= 0) this.behind[t] = c
      this.tail[m] = c
      l = m
    }
    while (this.nClaim[c] > 0 && this.odo[c] >= this.cRel[c * CLAIMS]) this.release(c)
  }
  /** Metres until this car would touch the visitor's car on its way. Only used while the visitor drives. */
  private cabGap(c: number, reach: number): number {
    const dx = this.cabX - this.X[c],
      dy = this.cabY - this.Y[c]
    if (dx * dx + dy * dy > (reach + 7) * (reach + 7)) return 1e9
    // side by side already, a hand's breadth apart: then with less room, or both would wait for each other for ever
    this.point(c, 0)
    const h = this.half[c],
      close = boxesTouch(
        this.at[0],
        this.at[1],
        this.at[3],
        h,
        this.wide[c] + 0.3,
        this.cabX,
        this.cabY,
        this.cabH,
        2.15,
        0.95,
      ),
      w = this.wide[c] + (close ? 0.06 : 0.3)
    for (let d = 0; d < reach; d += 1) {
      this.point(c, d)
      if (boxesTouch(this.at[0], this.at[1], this.at[3], h, w, this.cabX, this.cabY, this.cabH, 2.15, 0.95))
        return d < 1 ? 0.4 : d - 0.6
    }
    return 1e9
  }
  private wouldHitCab(c: number, ds: number): boolean {
    const dx = this.cabX - this.X[c],
      dy = this.cabY - this.Y[c]
    if (dx * dx + dy * dy > 100) return false
    this.point(c, ds - AXLE)
    const x = this.at[0],
      y = this.at[1]
    this.point(c, ds + AXLE)
    return boxesTouch(
      (x + this.at[0]) / 2,
      (y + this.at[1]) / 2,
      Math.atan2(this.at[1] - y, this.at[0] - x),
      this.half[c] + 0.12,
      this.wide[c] + 0.12,
      this.cabX,
      this.cabY,
      this.cabH,
      2.15,
      0.93,
    )
  }
  /** Remembers the last pose and works out the new one, but only for cars somebody can see. A hidden car keeps driving on its lane by the same rules. */
  draw(sees: (piece: number, x: number, y: number) => boolean, all: boolean): void {
    const N = this.net
    for (let c = 0; c < this.n; c++) {
      if (this.mode[c] !== RAIL) {
        if (this.mode[c] === GONE) this.seen[c] = 0
        continue
      }
      const l = this.path[c * PATH + 1],
        k = N.off[l] + Math.min(N.cnt[l] - 1, Math.round(this.s[c] / N.step[l])),
        was = this.seen[c]
      this.piece[c] = N.PC[k]
      const see = c === 0 || (sees(N.PC[k], N.X[k], N.Y[k]) && (all || N.kind[l] !== LOOP || N.open.has(l)))
      this.seen[c] = see ? 1 : 0
      if (!see && !all) continue
      this.PX[c] = this.X[c]
      this.PY[c] = this.Y[c]
      this.PZ[c] = this.Z[c]
      this.PH[c] = this.H[c]
      this.PN[c] = this.N[c]
      this.pose(c)
      if (!was) {
        this.PN[c] = this.N[c]
        this.PX[c] = this.X[c]
        this.PY[c] = this.Y[c]
        this.PZ[c] = this.Z[c]
        this.PH[c] = this.H[c]
      } else this.PH[c] = this.H[c] - wrap(this.H[c] - this.PH[c])
    }
  }
}
