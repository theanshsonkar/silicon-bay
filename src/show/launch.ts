import type { BuildingDef } from '../sim/mapformat.ts'
import { centroid, clamp } from '../sim/geom.ts'
import { DOCK, STAND, TITLE_TO } from './growth.ts'

/** The rocket: goes up and out of the picture; after a short wait the lower stage comes down from above and is caught by the tower. A pure function of time, 0 to LENGTH seconds; every moment can be asked for directly.
 *  The flight high up is left out. The heavy lift-off and the last metres before the catch keep nearly their real pace. All lengths stand in SECONDS.
 *
 *  All places are metres in the model's own axes (as in the model script): pad at PAD, tower axis at TOWER, the water lies towards -y. */
export const PAD = [-4, 3.5, 8.9] as const,
  TOWER = [-20, 3.5] as const
export const BOOSTER_H = 31,
  SHIP_H = 22.6,
  RADIUS = 2.9,
  PIN = 26.03,
  LIFT = 9.5,
  OPEN = 30,
  SWING = 82
/** chopsticks: sideways place when closed, reach, and thickness at a distance from the tower axis */
export const ARM_Y = 3.78,
  ARM_LONG = 29.5,
  armR = (x: number): number => 1 - (0.58 * (x - 5.4)) / 24
/** height of the arm axis over ground when the pins just rest on the rails and the booster stands on the table */
export const ARM_Z = PAD[2] + PIN - 0.02 - (armR(PAD[0] - TOWER[0]) + 0.24)
/** the lengths of the parts, in one place. Everything below follows from them */
export const SECONDS = {
  /** the last three seconds are counted aloud before every flight: 3, 2, 1 */ countdown: 5.3,
  climb: 4.5,
  wait: 1.1,
  landing: 5.2,
  cheer: 1.8,
  /** quiet work afterwards, no camera waits for it */ setBack: 8,
}
/** over this height (skirt over the table) both stages are not drawn: for views that can look up, seat and drone */
export const HIDE = 200,
  HIGHEST = 230
const Z = SECONDS
export const COUNT = Z.countdown,
  /** the 3 appears */ THREE = COUNT - 3,
  GONE = COUNT + Z.climb,
  BACK = GONE + Z.wait,
  CATCH = BACK + Z.landing,
  WALK = CATCH - 1.4,
  SHOW = CATCH + Z.cheer,
  SET = SHOW + 1,
  DOWN = SHOW + Z.setBack - 1.5,
  LENGTH = SHOW + Z.setBack
/** Every number of the event at one moment. */
export interface Pose {
  /** skirt of the booster and of the ship: place, lean towards the water, lean towards the tower (radians); seen: 1 = there, 0 = not drawn */
  booster: Float64Array
  ship: Float64Array
  boosterSeen: number
  shipSeen: number
  /** the arms: height over their pad position, opening in degrees; bridge to the ship: turn in degrees */
  lift: number
  open: number
  bridge: number
  /** engines: power 0 to 1, how many burn */ fire: number
  engines: number
  /** the grid fins, radians */ fins: number
  /** light on the ground, 0 to 1 */ glow: number
  water: number
  cheer: number
  look: number
}
export const newPose = (): Pose => ({
  booster: new Float64Array(5),
  ship: new Float64Array(5),
  boosterSeen: 1,
  shipSeen: 1,
  lift: 0,
  open: 0,
  bridge: 0,
  fire: 0,
  engines: 0,
  fins: 0,
  glow: 0,
  water: 0,
  cheer: 0,
  look: 0,
})
type Knot = [t: number, value: number, slope: number]
/** Smooth curve through times, values and slopes: no jump in speed anywhere. */
function curve(k: Knot[], t: number): number {
  if (t <= k[0][0]) return k[0][1]
  let i = 0
  while (i < k.length - 2 && t > k[i + 1][0]) i++
  const a = k[i],
    b = k[i + 1]
  if (t >= b[0]) return b[1]
  const h = b[0] - a[0],
    u = (t - a[0]) / h,
    v = 1 - u
  return a[1] * (1 + 2 * u) * v * v + b[1] * u * u * (3 - 2 * u) + h * (a[2] * u * v * v - b[2] * u * u * v)
}
const ramp = (t: number, a: number, b: number): number => {
  const u = clamp((t - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}
const TOP = 150,
  POWER = 2.6
const UP: Knot[] = [
  [BACK, TOP, -62],
  [CATCH - 2.6, LIFT + 16, -13],
  [WALK, LIFT + 2.5, -1.9],
  [CATCH, LIFT, 0],
  [SET, LIFT, 0],
  [DOWN, 0, 0],
]
const SEA: Knot[] = [
    [BACK, 11, -3.4],
    [WALK - 0.3, 0, 0],
  ],
  SIDE: Knot[] = [
    [BACK, 3.4, -0.6],
    [WALK, 0, 0],
  ],
  LEAN: Knot[] = [
    [BACK, 0.08, 0],
    [BACK + 1.6, -0.09, 0],
    [WALK, 0, 0],
  ],
  TILT: Knot[] = [
    [BACK, -0.03, 0],
    [BACK + 1.6, 0.06, 0],
    [WALK, 0, 0],
  ]
/** leans about a point `p` over the skirt, which stays where it would be upright */
function place(o: Float64Array, x: number, y: number, z: number, sea: number, tow: number, p: number): void {
  // the top direction of the body: first towards the tower (-x), then towards the water (-y)
  const ax = -Math.sin(tow),
    c = Math.cos(tow),
    ay = -Math.sin(sea) * c,
    az = Math.cos(sea) * c
  o[0] = x - ax * p
  o[1] = y - ay * p
  o[2] = z + p - az * p
  o[3] = sea
  o[4] = tow
}
const hide = (z: number): number => 1 - ramp(z, HIDE - 8, HIDE)
export function launchAt(time: number, o: Pose): Pose {
  const t = clamp(time, 0, LENGTH),
    f = Math.max(0, t - COUNT) / Z.climb,
    rise = t < BACK,
    z = rise ? HIGHEST * Math.pow(f, POWER) : curve(UP, t),
    q = t - CATCH,
    B = o.booster,
    S = o.ship
  const sway =
    q > 0 && t < DOWN
      ? 0.03 * Math.sin(q * 2.4) * Math.exp(-q * 0.6) * (1 - ramp(t, SET, SET + 2)) * (1 - Math.exp(-q * 3))
      : 0
  if (rise) place(B, PAD[0], PAD[1] - 5 * Math.pow(f, 3.2), PAD[2] + z, 0.07 * ramp(t, COUNT + 1.5, GONE), 0, 13)
  else place(B, PAD[0] + curve(SIDE, t), PAD[1] - curve(SEA, t), PAD[2] + z, curve(LEAN, t), curve(TILT, t) + sway, PIN)
  o.boosterSeen = hide(z)
  const c = Math.cos(B[4])
  S[0] = B[0] - Math.sin(B[4]) * BOOSTER_H
  S[1] = B[1] - Math.sin(B[3]) * c * BOOSTER_H
  S[2] = B[2] + Math.cos(B[3]) * c * BOOSTER_H
  S[3] = B[3]
  S[4] = B[4]
  o.shipSeen = rise ? o.boosterSeen : 0 // the ship does not come back
  // tower. The arms go up to the place of the catch while nobody is between them
  o.lift = t < COUNT + 3 ? 0 : t < SET ? LIFT * ramp(t, COUNT + 3, BACK) : curve(UP, t)
  o.open = OPEN * (ramp(t, THREE + 0.1, COUNT - 0.25) - ramp(t, WALK - 0.7, CATCH - 0.1))
  o.bridge = SWING * ramp(t, THREE + 0.05, COUNT - 0.35)
  // fire: all engines up, 13 and then 3 at the end
  o.fire = rise ? ramp(t, COUNT - 0.7, COUNT + 0.1) : 0.8 * (1 - ramp(t, CATCH - 0.25, CATCH + 0.15))
  if (rise && z > HIDE + 20) o.fire = 0
  o.engines = rise ? 33 : t < WALK - 0.8 ? 13 : 3
  o.fins = rise ? 0 : (1 - ramp(t, WALK, CATCH)) * (0.32 * Math.sin(t * 2.3) + 0.16 * Math.sin(t * 5.1 + 1))
  o.glow = o.fire * Math.exp(-Math.max(0, z) / 32) * (0.86 + 0.14 * Math.sin(t * 31) * Math.sin(t * 17.3))
  o.water = ramp(t, THREE, COUNT - 0.4) * (1 - ramp(t, COUNT + 3, COUNT + 4.5))
  o.cheer = ramp(t, CATCH + 0.2, CATCH + 0.8) * (1 - ramp(t, SHOW, SHOW + 3))
  o.look = ramp(t, 0.3, 1.5) * (1 - ramp(t, SHOW, SHOW + 3))
  return o
}
/** What the board shows. */
/** the figure of the count at this moment, 0 = none */ export const figure = (t: number): number =>
  t < THREE || t >= COUNT ? 0 : Math.max(1, Math.ceil(COUNT - t - 1e-9))
/** Few words, each one a new picture for the card. Until the count the camera is on its way past the tower */
export const board = (t: number): string => {
  const n = figure(t)
  return n ? String(n) : t < THREE || t >= DOWN ? 'READY' : t < BACK ? 'LIFTOFF' : t < CATCH ? 'LANDING' : 'CAUGHT!'
}

/** Steam, trail and confetti: where each piece is follows from the time. Nothing is remembered between two pictures. */
interface Cloud {
  t: number
  life: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  r0: number
  r1: number
}
export class Clouds {
  private list: Cloud[] = []
  readonly max = 128
  count = 0
  /** x, y, z, radius; and how solid, how much lit by the fire */ readonly at = new Float32Array(this.max * 4)
  readonly look = new Float32Array(this.max * 2)
  constructor() {
    const g = 0.618034,
      p = newPose(),
      P = PAD
    for (let i = 0; i < 44; i++) {
      const a = i * g * Math.PI * 2,
        v = 8 + ((i * 5) % 7) * 1.9,
        late = i / 44
      this.list.push({
        t: COUNT - 1.2 + i * 0.1,
        life: 5.4 - late,
        x: P[0] + Math.cos(a) * (3 + (i % 3)),
        y: P[1] + Math.sin(a) * (3 + (i % 3)),
        z: 1,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vz: 0.5 + (i % 4) * 0.45,
        r0: 1.3,
        r1: 4.4 + ((i * 3) % 5) * 0.85,
      })
    } // water and steam: a broad low cloud that rolls out to all sides
    for (let i = 0, t = COUNT + 0.5, h = -9; i < 52 && t < GONE; t += 0.01) {
      launchAt(t, p)
      const up = clamp(h / 100, 0, 1)
      if (p.booster[2] - h < 1.55 + 0.9 * up) continue
      h = p.booster[2]
      if (h > 100) break
      i++
      const w = i * 2.4,
        q = (i * 0.754877) % 1,
        wide = 1.45 - 0.6 * up,
        off = (0.4 + 1.5 * q) * wide
      this.list.push({
        t: t + 0.1 + 0.05 * q,
        life: 3.7 + 1.3 * ((i * 0.569841) % 1),
        x: p.booster[0] + Math.cos(w) * off,
        y: p.booster[1] + Math.sin(w) * off,
        z: Math.max(2.5, h - 9),
        vx: Math.cos(w) * 1.5 * wide + 0.5,
        vy: Math.sin(w) * 1.5 * wide,
        vz: -0.6 - 0.5 * q,
        r0: (1.5 + 1.5 * ((i * 0.618034) % 1)) * wide,
        r1: (3.4 + 3.2 * q) * wide,
      })
    } // the trail: overlapping puffs of many sizes, thick below, still drifting while everybody waits
    for (let i = 0; i < 22; i++) {
      const a = i * g * Math.PI * 2,
        t = WALK - 1.3 + i * 0.12,
        v = 4 + (i % 4)
      this.list.push({
        t,
        life: 4,
        x: P[0] + Math.cos(a) * 3,
        y: P[1] + Math.sin(a) * 3,
        z: 1.2,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vz: 0.9,
        r0: 0.8,
        r1: 3.4,
      })
    } // the landing
    for (let i = 0; i < 20; i++) {
      const a = i * g * Math.PI * 2,
        u = Math.sqrt((i + 0.5) / 20),
        v = 1.2 + 3.4 * u
      this.list.push({
        t: THREE + 2.5 * u,
        life: 2.6,
        x: P[0] + Math.cos(a) * 2.6,
        y: P[1] + Math.sin(a) * 2.6,
        z: 5.6 - 3 * u,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        vz: 0.9 - 0.8 * u,
        r0: 0.5 + 0.5 * u,
        r1: 1.3 + 2 * u,
      })
    } // the count: white breath from under the table, more and larger with every second
    this.list.sort((a, b) => a.t - b.t)
  }
  update(t: number, glow: number): void {
    let n = 0
    for (let i = 0; i < this.list.length && n < this.max; i++) {
      const c = this.list[i],
        a = t - c.t
      if (a < 0) break
      if (a >= c.life) continue
      const u = a / c.life,
        k = (1 - Math.exp(-a * 0.9)) / 0.9
      this.at[n * 4] = c.x + c.vx * k
      this.at[n * 4 + 1] = c.y + c.vy * k
      this.at[n * 4 + 2] = c.z + c.vz * a
      this.at[n * 4 + 3] = c.r0 + (c.r1 - c.r0) * Math.sqrt(u)
      this.look[n * 2] = Math.min(1, a * 5) * (1 - u) ** 1.3
      this.look[n * 2 + 1] = c.z < 6 ? glow : 0
      n++
    }
    this.count = n
  }
}
export const CONFETTI = 70,
  BIRDS = 11
/** One piece of confetti: place and turn in out; false = not there. */
export function confetti(i: number, t: number, out: Float64Array): boolean {
  const a = t - CATCH - 0.2 - (i % 7) * 0.12,
    g = (i * 0.618034) % 1,
    h = (i * 0.754877) % 1
  if (a < 0 || a > 6.5) return false
  const w = g * Math.PI * 2,
    k = (1 - Math.exp(-a * 1.6)) / 1.6
  out[0] = 4 + Math.cos(w) * (6 + 12 * h) * k + Math.sin(a * 2 + i) * 0.8
  out[1] = -10 + Math.sin(w) * (6 + 12 * h) * k
  out[2] = 2 + 27 * k - 2.35 * a
  out[3] = a * (3 + h * 5) + i
  return out[2] > 0.1
}
/** One bird that sits on the hall and flies off when the horn sounds. */
export function bird(i: number, t: number, out: Float64Array): boolean {
  const a = t - 0.3 - (i % 4) * 0.15,
    g = (i * 0.618034) % 1
  out[0] = 12 + ((i * 1.7) % 13)
  out[1] = 1 + i * 1.6
  out[2] = 18.9
  out[3] = 0
  out[4] = -1.57
  if (a <= 0 || t > LENGTH - 2) return true
  const w = -0.6 + g * 1.4 + a * 0.1,
    k = ((a * a) / (a + 1.2)) * 11
  out[0] += Math.cos(w) * k
  out[1] += Math.sin(w) * k
  out[2] += 9 * (1 - Math.exp(-a * 0.5)) + Math.sin(a * 3 + i) * 0.5
  out[3] = Math.sin(a * 17 + i) * 0.8
  out[4] = w
  return a < 12
}

/** The short launch at the end of the opening: second of the opening -> second of the event. The count begins three seconds before the hit of the music and ends exactly on it; the rocket is gone soon after the camera sets off. The catch comes when the camera has got into the cab: the tower is then at the left of the windscreen, without the camera turning for it. The work after the catch is run through. */
const HOME = DOCK - 0.2,
  QUICK: [number, number][] = [
    [TITLE_TO - 3, THREE],
    [TITLE_TO, COUNT],
    [STAND + 0.3, GONE],
    [DOCK - 3.2, BACK],
    [DOCK - 0.95, CATCH - 2.6],
    [HOME, CATCH],
    [DOCK + 0.1, SET],
    [DOCK + 1, DOWN],
  ]
/** then a new ship pops up on the booster, like everything in this opening */ const FRESH = DOCK + 1,
  POP = 0.4
/** running mode: seconds the booster hangs in the arms, and for lowering it. With the new ship and the count of three: under five from catch to fire */ const HELD = 0.45,
  LOWERED = 1.3
export const QUICK_END = FRESH + POP
export function quickAt(clock: number): number {
  const K = QUICK
  if (clock < K[0][0]) return -1
  let i = 0
  while (i < K.length - 2 && clock > K[i + 1][0]) i++
  const [a, x] = K[i],
    [b, y] = K[i + 1]
  return Math.min(y, x + ((y - x) * (clock - a)) / (b - a))
}
/** moments of the opening for the sound */ export const OFF = TITLE_TO - 0.55,
  BACK_HOME = HOME

/** One pad in the world: starts by itself, by a click, and can be cut off at any time. */
export class Launch {
  readonly building: string
  readonly x: number
  readonly y: number
  readonly z: number
  readonly turn: number
  t = -1
  last = -1e9
  readonly pose = newPose()
  private c: number
  private s: number
  /** 0 to 1: a soft change after a cut */ fade = 1
  launches = 0
  /** 1 = a ship stands on the booster */ ship = 1
  constructor(b: BuildingDef) {
    const m = centroid(b.outline),
      l = b.launch ?? {}
    this.building = b.id
    this.turn = ((l.turn ?? 90) * Math.PI) / 180
    this.x = l.at?.[0] ?? m[0] + 2.75
    this.y = l.at?.[1] ?? m[1] - 2
    this.z = l.at?.[2] ?? 0
    this.c = Math.cos(this.turn)
    this.s = Math.sin(this.turn)
    launchAt(0, this.pose)
  }
  get running(): boolean {
    return this.t >= 0
  }
  /** short: the running mode, one flight after the other while somebody sees the pad; it begins with the 3. Otherwise the long launch of the stop: the camera has its way past the tower first. soon: the long one from the 3 on (a click by the way: nobody waits) */
  start(now: number, short = false, soon = short): boolean {
    if (this.running) return false
    this.t = soon ? THREE : 0
    this.ship = 1
    this.pop = -1
    this.short = this.quickly = short
    if (!short) this.turned = false
    this.last = now
    this.launches++
    return true
  }
  /** running mode, from its start on */ short = false
  /** brisk work on the ground */ private quickly = false
  /** the bridge is still turned away from the last flight */ private turned = false
  /** for how long the pad has been in the picture, seconds */ private seen = 0
  private pop = -1
  /** Ends it here and now, whatever is going on: everything stands ready again, faded in softly. */
  cut(): void {
    if (this.running) {
      this.t = -1
      this.fade = 0
      this.ship = 1
      this.ready()
    }
  }
  /** The opening shows the flight at its own pace; clock < 0: the opening is over or was left, all stands ready at once, as if nothing had been. */
  quick(clock: number): void {
    const t = clock < 0 || clock >= QUICK_END ? -1 : quickAt(clock)
    if (t < 0 && this.t < 0) return
    this.t = t
    this.fade = 1
    this.ship = 1
    if (t < 0) {
      this.ready()
      return
    }
    launchAt(t, this.pose)
    if (clock > FRESH) this.fresh((clock - FRESH) / POP, false)
  }
  private ready(): void {
    launchAt(0, this.pose)
    this.pose.shipSeen = this.ship
  }
  /** The new ship pops up on the booster; the bridge turns back to it, or stays away when the next flight follows at once. u: 0 to 1 */
  private fresh(u: number, away: boolean): void {
    const v = 1 - u,
      p = this.pose,
      B = p.booster,
      S = p.ship
    p.shipSeen = Math.max(0.001, 1 - v * v * v * (1 - 3.2 * u))
    p.bridge = away ? SWING : SWING * v * v
    S[0] = B[0]
    S[1] = B[1]
    S[2] = B[2] + BOOSTER_H
    S[3] = S[4] = 0
  }
  /** something about it moves: a flight, or the new ship */ get busy(): boolean {
    return this.running || this.pop >= 0
  }
  /** there is something to see for the camera at the rocket */ get show(): boolean {
    return this.short ? this.busy : this.running && this.t < SHOW
  }
  /** watched: the pad is in the picture. Then one flight follows the other: at most five seconds from the catch to the next engines. Out of the picture it ends after the flight that is on; back in the picture the next one begins soon. free: nothing speaks against it (the cab does not come to its stop here). */
  step(dt: number, now: number, watched: boolean, free: boolean): void {
    this.fade = Math.min(1, this.fade + dt * 1.6)
    this.seen = watched ? this.seen + dt : Math.max(0, this.seen - 3 * dt)
    if (this.t >= 0) {
      if (this.t >= SET) this.quickly = true
      const v = !this.quickly || this.t < CATCH ? 1 : this.t < SET ? (SET - CATCH) / HELD : (DOWN - SET) / LOWERED,
        to = this.t < SET ? SET : DOWN
      this.t = v === 1 ? this.t + dt : Math.min(to, this.t + dt * v)
      launchAt(this.t, this.pose)
      if (this.turned) this.pose.bridge = SWING
      if (this.t >= DOWN) {
        this.t = -1
        this.pop = 0
        this.ship = 0
        this.fresh(0, true)
      }
      return
    }
    const go = watched && free
    if (this.pop >= 0) {
      this.pop = Math.min(1, this.pop + dt / POP)
      this.turned = go
      this.fresh(this.pop, go)
      if (this.pop < 1) return
      this.pop = -1
      this.ship = 1
      if (go) {
        this.start(now, true)
        launchAt(this.t, this.pose)
        this.pose.bridge = SWING
      } else this.ready()
      return
    }
    if (go && this.seen > 1.5) this.start(now, true)
  }
  world(x: number, y: number, z: number, out: Float64Array): void {
    out[0] = this.x + x * this.c - y * this.s
    out[1] = this.y + x * this.s + y * this.c
    out[2] = this.z + z
  }
  /** The rocket camera: stands over the water and does not move. Own choice of the visitor. eye, look, lens */
  view(out: Float64Array, tall = false): void {
    this.world(18, -78, 15, out)
    const a = out[0],
      b = out[1],
      c = out[2]
    this.world(tall ? -9 : -4, 3, tall ? 38 : 35, out)
    out[3] = out[0]
    out[4] = out[1]
    out[5] = out[2]
    out[0] = a
    out[1] = b
    out[2] = c
    out[6] = 20
  }
  /** How loud the engines are at a place: the sound needs its time to get there. */
  loud(x: number, y: number): number {
    if (this.t < 0) return 0
    const d = Math.hypot(x - this.x, y - this.y),
      t = this.t - d / 343
    if (t < 0) return 0
    launchAt(t, this.ear)
    const h = this.ear.booster[2]
    return (
      (this.ear.fire * (this.ear.engines > 20 ? 1 : this.ear.engines > 5 ? 0.7 : 0.5) + this.ear.water * 0.12) /
      (1 + Math.hypot(d, h) / 90)
    )
  }
  private ear = newPose()
}
