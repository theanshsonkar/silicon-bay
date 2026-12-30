import type { Net } from './net.ts'
import type { Rng } from './rng.ts'
import type { Traffic } from './traffic.ts'
import { clamp, dist } from './geom.ts'
/** group that is indoors: does not walk, is not seen */ export const IN = 3

/** People: groups that walk in a loose file on the right side of the pavement, wait at zebras and cross; and groups that stand together. */
export const WALK = 0,
  WAIT = 1,
  PAUSE = 2
const FILE = 0.85 // metres between two people of a group
export class People {
  readonly net: Net
  private T: Traffic
  private rng: Rng
  readonly groups: number
  readonly count: number
  readonly w: Int32Array
  readonly dir: Int8Array
  readonly s: Float64Array
  readonly v: Float64Array
  readonly wish: Float64Array
  readonly state: Uint8Array
  readonly timer: Float64Array
  private next: Int32Array
  private nextDir: Int8Array
  private pw: Int32Array
  private pd: Int8Array
  private holds: Int32Array
  readonly size: Uint8Array
  readonly first: Int32Array
  private cool: Float64Array
  private ask: Uint8Array
  private started: Float64Array
  // one entry per person
  readonly X: Float64Array
  readonly Y: Float64Array
  readonly Z: Float64Array
  readonly H: Float64Array
  readonly PX: Float64Array
  readonly PY: Float64Array
  readonly PH: Float64Array
  readonly seen: Uint8Array
  readonly phase: Float64Array
  readonly tint: Uint8Array
  readonly group: Int32Array
  readonly piece: Int16Array
  private side: Float64Array
  private at = new Float64Array(4)
  private len: Float64Array

  constructor(net: Net, T: Traffic, wantPeople: number, rng: Rng) {
    this.net = net
    this.T = T
    this.rng = rng
    const sizes: number[] = []
    let standing = 0
    for (const s of net.spots) standing += s.n
    standing = Math.min(standing, Math.floor(wantPeople * 0.5))
    let left = Math.max(0, wantPeople - standing)
    if (!net.walks.length) left = 0
    while (left > 0) {
      const r = rng.next(),
        k = Math.min(left, r < 0.4 ? 1 : r < 0.72 ? 2 : r < 0.9 ? 3 : 4)
      sizes.push(k)
      left -= k
    }
    const g = (this.groups = sizes.length),
      n = (this.count = standing + sizes.reduce((a, b) => a + b, 0)),
      f = (k: number): Float64Array => new Float64Array(k)
    this.w = new Int32Array(g)
    this.dir = new Int8Array(g)
    this.s = f(g)
    this.v = f(g)
    this.wish = f(g)
    this.state = new Uint8Array(g)
    this.timer = f(g)
    this.next = new Int32Array(g).fill(-1)
    this.nextDir = new Int8Array(g)
    this.pw = new Int32Array(g).fill(-1)
    this.pd = new Int8Array(g)
    this.holds = new Int32Array(g).fill(-1)
    this.size = new Uint8Array(sizes)
    this.first = new Int32Array(g)
    this.goX = f(g)
    this.goY = f(g)
    this.far = f(g)
    this.out = f(g)
    this.push = f(g).fill(-9)
    const z = Math.max(1, net.zebras.length)
    this.cool = f(z)
    this.ask = new Uint8Array(z)
    this.started = f(z)
    this.X = f(n)
    this.Y = f(n)
    this.Z = f(n)
    this.H = f(n)
    this.PX = f(n)
    this.PY = f(n)
    this.PH = f(n)
    this.seen = new Uint8Array(n)
    this.phase = f(n)
    this.tint = new Uint8Array(n)
    this.group = new Int32Array(n).fill(-1)
    this.piece = new Int16Array(n).fill(-1)
    this.gone = new Uint8Array(n)
    this.side = f(n)
    this.len = Float64Array.from(net.walks, w => w.line.len)
    let k = 0
    const sides: number[] = []
    net.walks.forEach((w, i) => {
      if (w.kind === 0 && w.line.len > 6) sides.push(i)
    })
    for (let i = 0; i < g; i++) {
      this.first[i] = k
      this.wish[i] = rng.range(1.05, 1.5)
      for (let t = 0; t < 400; t++) {
        const w = sides[rng.int(sides.length)]
        if (rng.next() * 80 > this.len[w]) continue
        const d = rng.next() < 0.5 ? 1 : -1,
          s = rng.range(4.5, this.len[w] - 0.5)
        let ok = true
        for (let o = 0; o < i; o++)
          if (this.w[o] === w && this.dir[o] === d && Math.abs(this.s[o] - s) < 5.5) ok = false
        if (ok || t > 390) {
          this.w[i] = w
          this.dir[i] = d
          this.s[i] = s
          break
        }
      }
      for (let m = 0; m < this.size[i]; m++, k++) {
        this.group[k] = i
        this.tint[k] = rng.int(12)
        this.phase[k] = rng.next() * 6
        this.side[k] = rng.range(-0.1, 0.1)
      }
    }
    for (const q of net.spots) {
      const face = Math.atan2(q.looks[1] - q.at[1], q.looks[0] - q.at[0])
      for (let m = 0; m < q.n && k < n; m++, k++) {
        const a = face + Math.PI + (m - (q.n - 1) / 2) * (q.n > 4 ? 1.05 : 1.3),
          r = 0.55 + 0.12 * q.n
        this.X[k] = this.PX[k] = q.at[0] + Math.cos(a) * r
        this.Y[k] = this.PY[k] = q.at[1] + Math.sin(a) * r
        this.H[k] = this.PH[k] = a + Math.PI
        this.tint[k] = rng.int(12)
        this.phase[k] = rng.next() * 6
        this.piece[k] = net.field.pieceAt(q.at[0], q.at[1])
      }
    }
    this.draw(null, 1, true)
  }
  /** Groups that belong to a house: indoors until `release`, then they run towards a place and go indoors again after `far` metres. */
  /** when somebody last stood behind this group with a foot still on a zebra: then it goes first, or cars and people wait for each other for ever */ private push: Float64Array
  /** seconds a group still needs from its door over the forecourt to the pavement; so long it does not go on */ private out: Float64Array
  private goX: Float64Array
  private goY: Float64Array
  private far: Float64Array
  /** Pieces of pavement a car is about to drive over: whoever is not on them yet waits. */
  /** 1 = out of the picture for a moment, 2 = for ever (stands before a camera) */ readonly gone: Uint8Array
  private bars: { w: number; a: number; b: number; on: boolean; /** who is inside hurries on */ haste: boolean }[] = []
  private shutNow = 0
  shut(w: number, a: number, b: number, on: boolean, haste = false): void {
    let q = this.bars.find(q => q.w === w && q.a === a && q.b === b)
    if (!q) this.bars.push((q = { w, a, b, on: false, haste }))
    if (q.on !== on) {
      q.on = on
      this.shutNow += on ? 1 : -1
    }
  }
  before(g: number): number {
    return this.s[g] < (this.size[g] - 1) * FILE ? this.pw[g] : -1
  }
  beforeDir(g: number): number {
    return this.pd[g]
  }
  private barred(g: number, w: number, dir: number, s: number): number {
    const L = this.len[w]
    let d = 1e9
    for (let k = 0; k < this.bars.length; k++) {
      const q = this.bars[k]
      if (!q.on || q.w !== w) continue
      const e = dir > 0 ? q.a - s : L - q.b - s
      if (e > -0.3 && e < d) d = Math.max(0, e)
    }
    void g
    return d
  }
  /** Is this group inside a piece that has to be empty? */
  private haste(w: number, dir: number, s: number, back: number): boolean {
    const L = this.len[w]
    for (let k = 0; k < this.bars.length; k++) {
      const q = this.bars[k]
      if (!q.on || !q.haste || q.w !== w) continue
      const a = dir > 0 ? q.a : L - q.b,
        b = dir > 0 ? q.b : L - q.a
      if (s > a && s - back < b) return true
    }
    return false
  }
  /** Takes the last free groups of one or two people for a house. */
  keep(n: number): number[] {
    const out: number[] = []
    for (let g = this.groups - 1; g >= 0 && out.length < n; g--)
      if (this.size[g] < 3 && this.state[g] !== IN) {
        this.away(g)
        out.push(g)
      }
    return out
  }
  private away(g: number): void {
    this.state[g] = IN
    this.w[g] = this.pw[g] = this.next[g] = -1
    this.v[g] = this.far[g] = 0
    for (let m = 0, k = this.first[g]; m < this.size[g]; m++, k++) this.seen[k] = 0
  }
  /** Nearest place on a pavement: [walk, metres along it] */
  nearest(x: number, y: number): [number, number] {
    let b = 1e9,
      w = -1,
      s = 0
    this.net.walks.forEach((q, i) => {
      if (q.kind !== 0 || q.line.len < 8) return
      const l = q.line
      for (let k = 0; k < l.n; k++) {
        const d = dist(l.x[k] - x, l.y[k] - y)
        if (d < b) {
          b = d
          w = i
          s = k * l.step
        }
      }
    })
    return [w, s]
  }
  /** Out of the door at (x, y) and off at a run. false = still under way, or somebody stands in front of the door. */
  release(g: number, x: number, y: number, tx: number, ty: number, speed: number, far: number): boolean {
    if (this.state[g] !== IN) return false
    const [w, s] = this.nearest(x, y)
    if (w < 0) return false
    const l = this.net.walks[w].line,
      L = l.len,
      d = dist(l.x[l.n - 1] - tx, l.y[l.n - 1] - ty) < dist(l.x[0] - tx, l.y[0] - ty) ? 1 : -1,
      at = d > 0 ? s : L - s
    for (let o = 0; o < this.groups; o++)
      if (this.w[o] === w && this.dir[o] === d && Math.abs(this.s[o] - at) < 4) return false
    this.w[g] = w
    this.dir[g] = d as 1 | -1
    this.s[g] = clamp(at, 1, L - 1)
    this.state[g] = WALK
    this.goX[g] = tx
    this.goY[g] = ty
    this.far[g] = far
    this.wish[g] = speed
    {
      this.point(w, d, this.s[g])
      const way = dist(this.at[0] - x, this.at[1] - y)
      this.out[g] = way > 4 ? way / speed : 0
    }
    for (let m = 0, k = this.first[g]; m < this.size[g]; m++, k++) {
      this.X[k] = this.PX[k] = x
      this.Y[k] = this.PY[k] = y
      this.seen[k] = 1
    }
    return true
  }
  private choose(g: number): void {
    const N = this.net,
      w = N.walks[this.w[g]],
      node = this.dir[g] > 0 ? w.b : w.a,
      o = N.nodes[node].walks
    let sum = 0
    if (this.far[g] > 0) {
      let b = 1e9
      for (const i of o)
        if (i !== this.w[g]) {
          const e = N.nodes[N.walks[i].a === node ? N.walks[i].b : N.walks[i].a],
            d = dist(e.x - this.goX[g], e.y - this.goY[g])
          if (d < b) {
            b = d
            this.next[g] = i
            this.nextDir[g] = N.walks[i].a === node ? 1 : -1
          }
        }
      if (b < 1e9) return
    }
    for (let i = 0; i < o.length; i++) if (o[i] !== this.w[g]) sum += N.walks[o[i]].kind === 2 ? 0.45 : 1
    if (sum === 0) {
      this.next[g] = this.w[g]
      this.nextDir[g] = -this.dir[g]
      return
    } // the end of the city: turn round
    let r = this.rng.next() * sum
    for (let i = 0; i < o.length; i++)
      if (o[i] !== this.w[g]) {
        r -= N.walks[o[i]].kind === 2 ? 0.45 : 1
        if (r < 0) {
          this.next[g] = o[i]
          this.nextDir[g] = N.walks[o[i]].a === node ? 1 : -1
          return
        }
      }
  }
  step(dt: number): void {
    const N = this.net,
      T = this.T,
      G = this.groups
    this.ask.fill(0)
    T.zLate.fill(0)
    for (let z = 0; z < this.cool.length; z++) if (this.cool[z] > 0) this.cool[z] -= dt
    for (let g = 0; g < G; g++) {
      if (this.state[g] === IN) continue
      const w = this.w[g],
        L = this.len[w],
        back = (this.size[g] - 1) * FILE
      let vt = this.wish[g],
        room = L - this.s[g]
      if (this.next[g] < 0 && room < 4) this.choose(g)
      if (this.holds[g] >= 0 && N.walks[w].kind !== 2 && this.s[g] - back > 0.3) {
        const z = this.holds[g]
        this.holds[g] = -1
        if (--T.zPeople[z] === 0) this.cool[z] = 5
      }
      // the group in front
      for (let o = 0; o < G; o++)
        if (o !== g) {
          if (this.state[o] === IN) continue
          const b = (this.size[o] - 1) * FILE
          let d = 1e9
          if (
            this.w[o] === w &&
            this.dir[o] === this.dir[g] &&
            (this.s[o] > this.s[g] || (this.s[o] === this.s[g] && o < g))
          )
            d = this.s[o] - b - this.s[g]
          else if (this.pw[o] === w && this.pd[o] === this.dir[g] && this.s[o] < b) d = L - this.s[g] + this.s[o] - b
          else if (this.next[g] >= 0 && this.w[o] === this.next[g] && this.dir[o] === this.nextDir[g])
            d = room + this.s[o] - b
          if (d < 3) {
            vt = Math.min(vt, Math.max(0, d - 0.9))
            if (this.holds[g] >= 0) this.push[o] = T.time
          }
        }
      // kerb of a zebra: cross only when no car has the right to it
      const n = this.next[g]
      if (n >= 0 && N.walks[n].kind === 2 && this.holds[g] < 0) {
        const z = N.walks[n].zebra,
          soon = T.zSoon[z] < (this.len[n] + back + room + 0.6) / this.wish[g] + 2.2,
          wait = T.zCarWait[z],
          cars = wait > 0 && T.time - wait > 4 && T.time - this.push[g] > 0.5
        if (room < 1.6) {
          if (this.state[g] !== WAIT) {
            this.state[g] = WAIT
            this.timer[g] = 0
          }
          this.timer[g] += dt
          if (
            T.zCars[z] === 0 &&
            !cars &&
            !soon &&
            (T.zPeople[z] === 0 || T.time - this.started[z] < 3) &&
            !this.cabAt(z)
          ) {
            if (T.zPeople[z]++ === 0) this.started[z] = T.time
            this.holds[g] = z
            this.state[g] = WALK
          } else if (this.timer[g] > 0.6 && this.cool[z] <= 0 && !cars && !soon) this.ask[z] = 1
        }
        if (this.holds[g] < 0) vt = Math.min(vt, Math.max(0, (room - 0.15) * 1.2))
      } else if (this.state[g] === WALK) {
        if (N.walks[w].kind === 0 && this.holds[g] < 0 && this.far[g] <= 0 && this.rng.next() < dt / 90) {
          this.state[g] = PAUSE
          this.timer[g] = this.rng.range(2, 6)
        }
      } else if (this.state[g] === PAUSE) {
        vt = 0
        this.timer[g] -= dt
        if (this.timer[g] <= 0) this.state[g] = WALK
      } else this.state[g] = WALK
      if (this.shutNow && this.holds[g] < 0 && this.haste(w, this.dir[g], this.s[g], back)) {
        if (this.state[g] === PAUSE) this.state[g] = WALK
        else if (vt >= this.wish[g] - 0.01) vt = 2.3
      }
      if (this.shutNow) {
        vt = Math.min(vt, this.barred(g, w, this.dir[g], this.s[g]) * 1.5)
        if (n >= 0 && room < 3) vt = Math.min(vt, this.barred(g, n, this.nextDir[g], -room) * 1.5)
      }
      this.toes[g] = 0
      if (T.cabFree && N.walks[w].kind === 2 && this.cabTouches(g)) {
        this.toes[g] = 1
        vt = this.v[g] = 0
      } /* a car right in front of the toes: at once */
      if (this.out[g] > 0) {
        this.out[g] -= dt
        vt = 0
      }
      if (this.holds[g] >= 0 && T.zSoon[this.holds[g]] < 30) {
        // the cab comes: off the road in time
        const z = this.holds[g],
          left = (N.walks[w].kind === 2 ? L - this.s[g] : room + this.len[n >= 0 ? n : w]) + back + 0.5,
          t = T.zSoon[z] - 1.2
        if (N.walks[w].kind === 2 || this.s[g] < back + 0.3) {
          if (left / Math.max(0.2, vt) > t && vt > 0) vt = Math.min(2.7, left / Math.max(0.4, t))
          if (left / 2.7 > t + 1) T.zLate[z] = 1
        }
      }
      const v = this.v[g]
      this.v[g] = vt > v ? Math.min(vt, v + 1.8 * dt) : Math.max(vt, v - 5 * dt)
      if (vt === 0 && this.v[g] < 0.05) this.v[g] = 0
      let s = this.s[g] + this.v[g] * dt
      if (s >= L) {
        if (n >= 0 && (N.walks[n].kind !== 2 || this.holds[g] >= 0)) {
          this.pw[g] = w
          this.pd[g] = this.dir[g]
          this.w[g] = n
          this.dir[g] = this.nextDir[g]
          this.next[g] = -1
          s -= L
        } else {
          s = L
          this.v[g] = 0
        }
      }
      this.s[g] = s
      if (this.far[g] > 0) {
        this.far[g] -= this.v[g] * dt
        if (this.far[g] <= 0) {
          if (this.holds[g] < 0 && N.walks[this.w[g]].kind !== 2) this.away(g)
          else this.far[g] = 0.01
        }
      }
    }
    for (let z = 0; z < this.ask.length; z++) T.zWant[z] = this.ask[z]
  }
  /** Is the visitor's car on this zebra or about to drive over it? */
  private cabAt(z: number): boolean {
    const T = this.T
    if (!T.cabFree) return false
    const l = this.net.zebras[z].line,
      m = l.n >> 1,
      dx = l.x[m] - T.cabX,
      dy = l.y[m] - T.cabY,
      d = dist(dx, dy)
    if (d > 22) return false
    const f = (dx * Math.cos(T.cabH) + dy * Math.sin(T.cabH)) * Math.sign(T.cabV || 1),
      v = Math.abs(T.cabV)
    return d < 7 || (f > 0 && f < 7 + v * 1.2 + (v * v) / 5)
  }
  private cabTouches(g: number): boolean {
    const T = this.T
    for (let m = 0, k = this.first[g]; m < this.size[g]; m++, k++) {
      const fx = Math.cos(this.H[k]) * 0.7,
        fy = Math.sin(this.H[k]) * 0.7,
        dx = this.X[k] + fx - T.cabX,
        dy = this.Y[k] + fy - T.cabY,
        c = Math.cos(T.cabH),
        s = Math.sin(T.cabH)
      if (Math.abs(dx * c + dy * s) < 2.15 + 0.7 && Math.abs(-dx * s + dy * c) < 0.93 + 0.7) return true
    }
    return false
  }
  /** the visitor's car stands right in front of this group */ private toes = new Uint8Array(512)
  private point(w: number, dir: number, s: number): void {
    const l = this.net.walks[w].line,
      q = clamp(dir > 0 ? s : l.len - s, 0, l.len) / l.step,
      i = Math.min(l.n - 2, q | 0),
      t = q - i,
      dx = l.x[i + 1] - l.x[i],
      dy = l.y[i + 1] - l.y[i],
      A = this.at
    A[0] = l.x[i] + dx * t
    A[1] = l.y[i] + dy * t
    A[2] = l.z[i] + (l.z[i + 1] - l.z[i]) * t
    A[3] = Math.atan2(dy * dir, dx * dir)
  }
  /** Places every person that can be seen. Unseen groups go on walking as one number on their path. */
  draw(sees: ((piece: number, x: number, y: number) => boolean) | null, dt: number, all: boolean): void {
    const N = this.net,
      A = this.at,
      k0 = 1 - Math.exp(-dt * 6)
    for (let g = 0; g < this.groups; g++) {
      if (this.state[g] === IN) continue
      this.point(this.w[g], this.dir[g], this.s[g])
      const pc = N.field.pieceAt(A[0], A[1]),
        see = !sees || sees(pc, A[0], A[1])
      for (let m = 0, k = this.first[g]; m < this.size[g]; m++, k++) {
        const was = this.seen[k]
        this.seen[k] = see && !this.gone[k] ? 1 : 0
        this.piece[k] = pc
        if (!see && !all) continue
        let s = this.s[g] - m * FILE,
          w = this.w[g],
          d = this.dir[g]
        if (s < 0 && this.pw[g] >= 0) {
          w = this.pw[g]
          d = this.pd[g]
          s += this.len[w]
        }
        this.point(w, d, s)
        const W = N.walks[w],
          e = Math.min(1, Math.min(s, this.len[w] - s) / 1.2),
          r = (W.kind === 2 ? 0.6 : W.half) * (0.35 + 0.65 * Math.max(0, e)) + (W.half > 0.4 ? this.side[k] : 0),
          tx = A[0] + Math.sin(A[3]) * r,
          ty = A[1] - Math.cos(A[3]) * r
        if (!was) {
          this.X[k] = this.PX[k] = tx
          this.Y[k] = this.PY[k] = ty
          this.H[k] = this.PH[k] = A[3]
          this.Z[k] = A[2]
          continue
        }
        this.PX[k] = this.X[k]
        this.PY[k] = this.Y[k]
        this.PH[k] = this.H[k]
        let dx = (tx - this.X[k]) * k0,
          dy = (ty - this.Y[k]) * k0
        if (this.toes[g]) dx = dy = 0
        else if (this.out[g] > 0) {
          const q = (this.wish[g] * dt) / Math.max(1e-6, dist(dx, dy))
          if (q < 1) {
            dx *= q
            dy *= q
          }
        }
        this.X[k] += dx
        this.Y[k] += dy
        this.Z[k] = A[2]
        const go = dist(dx, dy)
        this.phase[k] += go * 2.4
        if (go > 0.002) {
          let t = Math.atan2(dy, dx) - this.H[k]
          t -= Math.PI * 2 * Math.round(t / (Math.PI * 2))
          this.H[k] += t * Math.min(1, dt * 7)
        }
      }
    }
    if (sees)
      for (let k = 0; k < this.count; k++)
        if (this.group[k] < 0) this.seen[k] = !this.gone[k] && sees(this.piece[k], this.X[k], this.Y[k]) ? 1 : 0
  }
}
