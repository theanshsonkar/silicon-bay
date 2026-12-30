import { along3, fov3 } from './keys.ts'
import type { ReelShot, ShotDef, VisitDef, VisitKey } from '../sim/mapformat.ts'
import { clamp, wrap } from '../sim/geom.ts'
import type { World } from '../sim/world.ts'
import { DRIVE, JUMP, TOUR } from '../sim/cab.ts'
import { LAND, LEAVE, soft, STAND, WIDE, type Growth } from '../show/growth.ts'
import { Solid } from './solid.ts'
import { eye, Flight, NARROW, shot, toShot, runs } from './flight.ts'
import { SEAT, seatLook } from './seat.ts'
import { LONG, over, way } from './out.ts'
import { boarding, ease, JOINED, type Boarding } from './board.ts'

/** All cameras as plain numbers: where the eye is, where it looks, how wide. No three.js. Nobody leans: the horizon stays level in every view. */
/** no flight shall let the picture run faster than about this many of its own heights a second */ const CALM = 3.2
export const VIEWS = ['seat', 'behind', 'wheel', 'drone', 'bird', 'street'] as const
export type View = (typeof VIEWS)[number] | 'rocket' | 'visit'
export type Play = 'tour' | 'intro' | 'reel'
/** the fixed direction of the bird's-eye camera, same as the rendered pictures: 45 degrees round, 31 degrees down */
export const AZ = -Math.PI / 4,
  EL = (31 * Math.PI) / 180
/** the first picture of the opening: its size as a share of the last one, and how many metres it may reach beyond that */ const START =
  { size: 0.58, over: 20 }
/** the picture plane of the look from above: to the right, up, towards the eye */ export const PLANE = [
  [Math.SQRT1_2, Math.SQRT1_2, 0],
  [-Math.SQRT1_2 * Math.sin(EL), Math.SQRT1_2 * Math.sin(EL), Math.cos(EL)],
  [Math.SQRT1_2 * Math.cos(EL), -Math.SQRT1_2 * Math.cos(EL), Math.sin(EL)],
] as const
const RX = Math.SQRT1_2,
  RY = Math.SQRT1_2,
  FX = -Math.SQRT1_2,
  FY = Math.SQRT1_2,
  SIN = Math.sin(EL),
  COS = Math.cos(EL)
/** yaw and slope of the look from above */ const DOWN = [Math.atan2(FY, FX), EL]
/** Critically damped follower: no overshoot, no jerk at the start. Two numbers of state. */
class Ease {
  v = 0
  d = 0
  to(t: number, w: number, dt: number): number {
    const e = Math.exp(-w * dt),
      a = this.v - t,
      b = (this.d + w * a) * dt
    this.v = t + (a + b) * e
    this.d = (this.d - w * b) * e
    return this.v
  }
  set(t: number): void {
    this.v = t
    this.d = 0
  }
}
/** One thing after the other: fly to a view, or do something behind a soft fade. */
type Step = { fly: View } | { act: () => void }
/** seconds a soft fade takes */ const GHOST = 0.4
class Turn extends Ease {
  override to(t: number, w: number, dt: number): number {
    return super.to(this.v + wrap(t - this.v), w, dt)
  }
}

/** reduced motion: the opening goes on here, shortly before the doors open */ const QUIET = 15.7
export class Rig {
  readonly world: World
  readonly solid: Solid
  private grow: Growth | null
  view: View = 'bird'
  /** the film is wanted */ film = false
  play: Play = 'tour'
  /** seconds since the intro or the reel began */ clock = 0
  /** result: eye, point looked at, angle of view from top to bottom in radians; for the flat bird's-eye camera the metres from top to bottom instead */
  ex = 0
  ey = 0
  ez = 50
  lx = 0
  ly = 0
  lz = 0
  fov = 0.8
  flat = true
  tall = 100
  /** goes up by one at every cut: the picture side may hide it with a very short fade */ cuts = 0
  aspect = 16 / 9
  // looking round from the seat
  // the visitor's hand in every view near the ground: turned by, tilted by (radians), nearer or farther (logarithm)
  private yaw = new Ease()
  private pit = new Ease()
  private far = new Ease()
  private wantYaw = 0
  private wantPit = 0
  private wantFar = 0
  private free = 9
  holding = false
  private reach = new Ease()
  private handOf: View = 'bird'
  /** where the cab's passenger is asked to look, from outside: direction and slope in the world, or null */ point:
    ((ex: number, ey: number, ez: number, out: Float64Array) => boolean) | null = null
  private autoYaw = new Ease()
  private autoPit = new Ease()
  private pointed = new Float64Array(2)
  private refused = false
  // the bird's-eye camera: middle on the picture plane and metres from top to bottom
  /** how quickly the map follows the hand (1/s): the browser tells of the hand in uneven bunches, so every picture goes a part of the way that is left */ grip = 44
  readonly bird = {
    x: 0,
    y: 0,
    /** way the hand has gone and the picture not yet, and its speed */ ox: 0,
    oy: 0,
    fx: 0,
    fy: 0,
    tall: 150,
    wantTall: 150,
    /** run-out after the hand has let go */ vx: 0,
    vy: 0,
    /** speeds while it moves by itself: middle and logarithm of the height */ gx: 0,
    gy: 0,
    gt: 0,
    /** speed of the zoom */ zt: 0,
    follow: true,
    min: 22,
    /** the zoom holds this point of the ground plane at this place of the picture */ ax: 0,
    ay: 0,
    px: 0,
    py: 0,
    /** on its way to a whole picture */ goal: false,
    toX: 0,
    toY: 0,
  }
  /** the picture that has every company in it: left, bottom, right, top on the picture plane */ private all = [
    0, 0, 1, 1,
  ]
  /** letters, bridge and rocket: what an upright picture shows of it, left to right */ private heart = [0, 1]
  private box = [-1, -1, 1, 1]
  private head = new Turn()
  private eX = new Ease()
  private eY = new Ease()
  private eZ = new Ease()
  private first = true
  private trail = new Float64Array(3 * 128)
  private trailN = 0
  private pt = new Float64Array(4)
  private yawOut = new Turn()
  private pitOut = new Ease()
  // film
  shot = -1
  private shotAge = 0
  private shotNo = 0
  private filmView: View = 'behind'
  private seenBy: Uint8Array[] = []
  private placed = false
  private cx = 0
  private cy = 0
  private cz = 0
  private ch = 0
  /** slope of the cab, nose up = + */ private cn = 0

  /** height of the drawn road above the simulation's, set by the picture */ top: (x: number, y: number) => number =
    () => 0
  constructor(w: World, solid = new Solid(w.net.map), grow: Growth | null = null) {
    this.world = w
    this.solid = solid
    this.grow = grow
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9
    for (const p of w.net.map.area) {
      const x = p[0] * RX + p[1] * RY,
        y = (p[0] * FX + p[1] * FY) * SIN
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x)
      d = Math.max(d, y)
    }
    this.box = [a, b, c, d]
    {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9
      for (const q of w.net.map.buildings)
        if (q.kind === 'company' || q.kind === 'garage')
          for (const p of q.outline) {
            const x = p[0] * RX + p[1] * RY,
              y = (p[0] * FX + p[1] * FY) * SIN
            a = Math.min(a, x)
            b = Math.min(b, y)
            c = Math.max(c, x)
            d = Math.max(d, y + (q.launch ? Math.max(70, q.height) : q.height) * COS)
          }
      if (a < c) this.all = [a - 9, b - 7, c + 9, d + 7]
      else this.all = [...this.box]
      a = 1e9
      c = -1e9
      for (const q of w.net.map.buildings)
        if (q.kind === 'title' || q.launch)
          for (const p of q.outline) {
            const x = p[0] * RX + p[1] * RY
            a = Math.min(a, x)
            c = Math.max(c, x)
          }
      this.heart = a < c && c - a < 400 ? [a - 6, c + 6] : [this.all[0], this.all[2]]
    }
    if (grow)
      grow.wait(
        (x, y, h) => {
          const u = x * RX + y * RY,
            v = (x * FX + y * FY) * SIN + h * 0.4 * COS
          for (let t = 0; t < WIDE; t += 0.1) {
            const f = this.opening(t)
            if (Math.abs(u - f[0]) < (f[2] * 0.5 * 16) / 9 && Math.abs(v - f[1]) < f[2] * 0.5) return t ? t : -9
          }
          return WIDE
        },
        (x, y) => {
          const f = this.opening(0),
            u = x * RX + y * RY,
            v = (x * FX + y * FY) * SIN
          return Math.hypot(u - f[0], v - f[1]) / f[2]
        },
      )
    // which road pieces every street camera sees
    for (const s of w.net.map.shots ?? [])
      this.seenBy.push(
        Uint8Array.from(w.net.pieces, p =>
          Math.hypot(p.at[0] - s.place[0], p.at[1] - s.place[1]) < s.reach &&
          this.solid.clear(...s.place, p.at[0], p.at[1], (p.at[2] ?? 0) + 1)
            ? 1
            : 0,
        ),
      )
    this.cx = w.cab.x
    this.cy = w.cab.y
    this.resetTrail()
  }
  get shots(): ShotDef[] {
    return this.world.net.map.shots ?? []
  }
  get reel(): ReelShot[] {
    return this.world.net.map.reel ?? []
  }
  get reelLength(): number {
    let t = 0
    for (const r of this.reel) t += r.seconds
    return t
  }
  /** Which view is on screen now. `view` is what the visitor wants; the picture follows with a flight or a fade. */
  get showing(): View {
    return this.rolling ? this.filmView : this.base
  }
  private base: View = 'bird'
  private rolling = false
  private steps: Step[] = []
  private flight: Flight | null = null
  private now = shot()
  private was = shot()
  private speed = shot()
  private known = false
  private goal = shot()
  private spot = new Float64Array(3)
  /** no flights, only fades (reduced motion) */ calm = false
  /** the last view near the cab: where "Back to cab" leads */ home: View = 'behind'
  /** share of the picture height that buttons take at the bottom while the visitor sits inside */ foot = 0
  /** the picture side copies the picture just drawn: the next one is a different one */ snap = false
  /** how much of that copy still lies over the picture, 1 to 0 */ ghost = 0
  private ghostFor = 0
  get flying(): boolean {
    return this.flight !== null
  }
  /** on a way that begins or ends high over the city: from there everything is seen, not only what the cab's street or a stop shows. Holds until the picture stands in the new view, also when a way is broken off. */ aloft = false

  /** the rocket camera, filled from outside: eye, look, lens. false = the show is over, back to the view before */ rocket:
    ((out: Float64Array, tall: boolean) => boolean) | null = null
  private roc = new Float64Array(7)
  // --- the camera that leaves the cab and shows the house
  /** the visit that is on: key time so far, and the companies it shows */ visit: {
    def: VisitDef
    keys: VisitKey[]
    t: number
    from: number
    to: number
    kind: 'halt' | 'along' | 'launch' | 'peek'
  } | null = null
  /** the visitor wants it at the stops */ visits = true
  /** time of the running launch, or -1; asked with true: start it */ launch: (
    start: boolean,
    anew?: boolean,
  ) => number = () => -1
  private asked = false
  private seenVisit = -1
  private e3 = new Float64Array(3)
  private l3 = new Float64Array(3)
  /** which company has its moment now, number in def.show, or -1 */
  get shown(): number {
    const v = this.visit
    if (!v) return -1
    let k = -1
    for (let i = 0; i < v.def.show.length; i++) if (v.t >= v.def.show[i].t - (v.kind === 'along' ? 5 : 0)) k = i
    return k < 0 ? 0 : k
  }
  /** On with the drive: the camera goes back to the cab. */
  leave(): void {
    if (!this.visit) return
    const V = this.world.cab,
      n = this.world.net.map.visits!.indexOf(this.visit.def),
      peek = this.visit.kind === 'peek'
    this.visit = null
    V.along = 0
    V.go(peek ? -1 : n)
    this.route(this.view)
  }
  /** While the visitor steers: a look at a company nearby. */
  peek(id: string): boolean {
    if (this.visit || this.play !== 'tour' || this.rolling || this.flight || this.steps.length) return false
    for (const def of this.world.net.map.visits ?? []) {
      const i = def.show.findIndex(s => s.id === id)
      if (i < 0) continue
      const next = def.show[i + 1]?.t ?? def.seconds
      this.begin(
        def,
        'peek',
        def.to ? def.show[i].t - 7 : def.show[i].t,
        def.to ? def.show[i].t + 7 : Math.min(next, def.show[i].t + 7),
      )
      return true
    }
    return false
  }
  /** The picture of what the camera now looks at is there: filled from outside. */ loaded: () => boolean = () => true
  private pausing = 0
  /** Be there now: the whole visit of this company from its first moment, from whatever is going on. The picture changes softly; behind it the cab is put to the stop. */
  there(id: string): boolean {
    const W = this.world,
      V = W.net.map.visits ?? [],
      n = V.findIndex(d => d.show.some(s => s.id === id))
    if (n < 0 || this.play !== 'tour') return false
    const def = V[n],
      i = def.show.findIndex(s => s.id === id)
    this.softly(() => {
      const C = W.cab,
        T = W.traffic,
        at = def.show[i].t
      let from = at
      if (def.to) {
        from = Math.max(0, at - 4.9)
        C.enter(n, from, def.speed!)
      } else C.arrive(W.net.stops.findIndex(s => s.visit === n))
      this.film = this.rolling = false
      if (this.view === 'bird' || this.view === 'street' || this.view === 'rocket') this.view = this.home
      this.bird.follow = true
      this.aloft = false
      this.free = 9
      this.wish = ''
      this.seenVisit = n
      this.visit = {
        def,
        keys: this.aspect < 1 ? def.tall : def.wide,
        t: from,
        from,
        to: def.seconds,
        kind: def.launch ? 'launch' : def.to ? 'along' : 'halt',
      }
      this.asked = false
      this.anew = true
      if (def.to) {
        C.along = def.speed!
        this.odo = T.odo[0] - from
      }
      C.outside = true
      this.base = 'visit'
      this.cut()
      this.pausing = 2
    })
    return true
  }
  private anew = false
  /** the company the visitor wants to be driven to: its moment comes when the cab is there, seen before or not */ private wish =
    ''
  /** Drive there: the cab goes, the camera waits for it. */
  bound(id: string): boolean {
    const C = this.world.cab,
      V = this.world.net.map.visits ?? [],
      n = V.findIndex(d => d.show.some(s => s.id === id))
    if (n < 0) return false
    const D = V[n],
      at = D.show.find(s => s.id === id)!.t,
      v = this.visit,
      row = D.to ? C.rowAt(n, at - 2) : -1
    if (row >= 0 && v?.def === D && v.kind === 'along') return true // on its way there already, past the others of the row
    if (row < 0 && !C.driveTo(this.world.net.stops.findIndex(s => s.visit === n))) return false
    this.leave()
    this.wish = id
    this.seenVisit = -1
    if (this.film) this.setFilm(false)
    if (this.view === 'bird' || this.view === 'street' || this.view === 'rocket') this.back()
    return true
  }
  private begin(def: VisitDef, kind: NonNullable<Rig['visit']>['kind'], from = 0, to = def.seconds): void {
    this.visit = { def, keys: this.aspect < 1 ? def.tall : def.wide, t: from, from, to, kind }
    this.asked = false
    this.steps = this.calm
      ? [
          {
            act: () => {
              this.base = 'visit'
              this.cut()
            },
          },
        ]
      : this.base === 'seat'
        ? [
            {
              act: () => {
                this.base = 'behind'
                this.cut()
              },
            },
            { fly: 'visit' },
          ]
        : [{ fly: 'visit' }]
  }
  private visiting(dt: number): void {
    const C = this.world.cab,
      T = this.world.traffic,
      b = this.view,
      near = b === 'seat' || b === 'behind' || b === 'wheel' || b === 'drone'
    C.outside =
      (this.visits || this.wish !== '' || (this.visit !== null && this.visit.kind !== 'peek')) &&
      this.play === 'tour' &&
      !this.film &&
      !this.rolling &&
      near
    if (!this.visit) C.along = 0
    this.world.room.t = this.visit && this.visit.kind !== 'along' ? this.visit.t : -1
    if (this.visit && this.visit.kind === 'peek') this.world.room.t = -1
    const v = this.visit
    if (!v) {
      const n = C.nextVisit
      if (n !== this.seenVisit && C.nextIn > 30) this.seenVisit = -1
      if (!C.outside || C.mode !== TOUR || this.flight || this.steps.length) return
      if (this.wish) {
        const to = C.to,
          id = this.wish,
          V = this.world.net.map.visits!
        if (to < 0) return
        const m = V.findIndex(d => d.show.some(s => s.id === id)),
          S = this.world.net.stops[to],
          D = V[m],
          at = D.show.find(s => s.id === id)!.t,
          row = D.to ? C.rowAt(m, at) : -1
        if (row < 0 && S.visit !== m) {
          this.wish = ''
          return
        }
        const d = row >= 0 ? 14 - row : C.left
        if (row < 0 && (d < 0 || d > (D.to ? 14 : 5))) return
        this.wish = ''
        this.seenVisit = m
        this.begin(D, D.launch ? 'launch' : D.to ? 'along' : 'halt', D.to ? 14 - d : D.launch ? 0 : at)
        if (D.to) {
          C.along = D.speed!
          this.odo = T.odo[0] + d - 14
        }
        return
      }
      if (n < 0 || n === this.seenVisit || this.free < 1.5) return
      const def = this.world.net.map.visits![n]
      if (def.to ? C.nextIn < 14 : C.nextIn < 5) {
        this.seenVisit = n
        this.begin(def, def.launch ? 'launch' : def.to ? 'along' : 'halt')
        if (def.to) {
          C.along = def.speed!
          this.odo = T.odo[0] + C.nextIn - 14
        }
      }
      return
    }
    if (
      (v.kind !== 'peek' && C.mode !== TOUR) ||
      (v.kind === 'peek' && C.mode === DRIVE && (C.gas !== 0 || C.steer !== 0 || C.aiming))
    ) {
      this.leave()
      return
    }
    if (this.pausing > 0) {
      C.pause()
      if (v.kind !== 'along') return
    }
    const there = this.base === 'visit' && (!this.flight || this.flight.t > this.flight.time * 0.55)
    if (v.kind === 'along')
      v.t = T.odo[0] - this.odo + (T.PX[0] === T.X[0] ? 0 : ((this.world.blend - 1) * T.v[0]) / 30)
    else if (v.kind === 'launch') {
      if (this.base === 'visit' && !this.flight && !this.asked) {
        this.asked = true
        v.t = Math.max(0, this.launch(true, this.anew))
        this.anew = false
      }
      if (this.asked) {
        const t = this.launch(false)
        v.t = t < 0 ? v.to + 1 : t
      }
    } else if (there) v.t += dt
    if (v.t > v.to - 0.7 && v.kind !== 'along') C.go()
    if (v.t >= v.to) this.leave()
  }
  private odo = 0
  /** angle of view for a window of any shape: what fits into 16:9 or 9:16 fits here too */
  private wide(f: number): number {
    const t = Math.tan(f / 2),
      A = this.aspect
    return 2 * Math.atan(A >= 1 ? Math.max(t, (t * 16) / 9 / A) : Math.max(t * 0.8, (t * 0.5625) / A))
  }
  private visitView(): void {
    const v = this.visit!,
      k = along3(v.keys, v.t, this.e3, this.l3),
      e = this.e3,
      l = this.l3
    this.flat = false
    this.ex = e[0]
    this.ey = e[1]
    this.ez = Math.max(0.6, e[2])
    this.lx = l[0]
    this.ly = l[1]
    this.lz = l[2]
    this.fov = this.wide(fov3(v.keys, k, v.t, 2 * Math.atan(this.aspect < 1 ? 0.7333 : 0.4219)))
  }
  choose(v: View): void {
    if (this.visit) {
      const n = this.visit.kind === 'peek' ? -1 : this.world.net.map.visits!.indexOf(this.visit.def)
      this.visit = null
      this.world.cab.along = 0
      this.world.cab.go(n)
      if (v === this.view) {
        this.route(v)
        return
      }
    }
    if (v === 'rocket' && !this.rocket) return
    const film = this.film
    this.film = false
    if (film && this.rolling) {
      this.base = this.filmView
      this.rolling = false
    }
    if (v !== 'rocket' && v !== 'bird' && v !== 'street') this.home = v
    if (v === 'bird') {
      this.bird.follow = true
      this.bird.goal = false
      this.bird.wantTall = Math.min(this.bird.wantTall, this.usual())
    }
    const same = this.view === v && !film
    this.view = v
    if (same && v !== 'bird') return
    this.route(v)
  }
  /** Down from the sky to the view one had before. */
  back(): void {
    this.choose(this.home)
  }
  /** Does something that changes the whole picture behind a soft fade. */
  softly(act: () => void): void {
    this.steps = [{ act }]
  }
  /** How one gets from what is on screen to view v. */
  private route(v: View): void {
    const D = this.door
    if (D && (v === 'seat' || v === 'behind')) {
      D.dir = v === 'seat' ? -1 : 1
      this.steps = []
      return
    }
    this.door = null
    if (
      !this.calm &&
      this.known &&
      !this.flight &&
      !this.steps.length &&
      ((this.base === 'seat' && v === 'behind') || (this.base === 'behind' && v === 'seat'))
    ) {
      const side = this.free_()
      if (side) {
        this.steps = []
        this.stepOut(v === 'behind' ? 1 : -1, side)
        return
      }
    } // nothing beside the cab: out through the window, and in again
    const air = this.flight !== null,
      b = this.base,
      near = (q: View): boolean => q === 'seat' || q === 'behind' || q === 'wheel' || q === 'drone',
      jump = (q: View): Step => ({
        act: () => {
          this.base = q
          this.cut()
        },
      }),
      outside = (q: View): boolean => q === 'behind' || q === 'wheel'
    if (b === 'visit' && !this.calm && this.known && (near(v) || v === 'bird')) {
      this.steps = v === 'seat' ? [{ fly: 'behind' }, jump('seat')] : [{ fly: v }]
      this.flight = null
      return
    }
    if (!this.known) {
      this.base = v
      this.steps = []
      this.first = true
      return
    } // nothing drawn yet
    this.steps =
      this.calm || (!air && !near(b) && b !== 'bird') || (!near(v) && v !== 'bird')
        ? [jump(v)]
        : v === 'bird'
          ? !air && b === 'seat'
            ? [jump('behind'), { fly: 'bird' }]
            : [{ fly: 'bird' }]
          : air || b === 'bird'
            ? v === 'seat'
              ? [{ fly: 'behind' }, jump('seat')]
              : [{ fly: v }]
            : outside(b) && outside(v)
              ? [{ fly: v }]
              : b === v
                ? []
                : [jump(v)]
    if (this.steps[0] && 'fly' in this.steps[0]) this.flight = null
  }
  /** the camera is on its way through the window: 1 out, -1 in; t: 0 seat, 1 behind the cab; turn, tilt: how the head was held when it left */
  private door: { dir: number; t: number; side: number; turn: number; tilt: number } | null = null
  private wayAt = new Float64Array(5)
  /** on the way from the seat to behind the cab or back */ get stepping(): boolean {
    return this.door !== null
  }
  /** On which side of the cab is there room for the camera in the next seconds: 1 left, -1 right, 0 on neither. */
  private free_(): number {
    const T = this.world.traffic,
      v = this.world.cab.speed,
      c = Math.cos(this.ch),
      s = Math.sin(this.ch)
    if (this.cz > 200) return 0
    for (const side of [1, -1]) {
      let ok = true
      for (let q = 0; ok && q <= 8; q++) {
        const t = (q / 8) * LONG,
          o = way(q / 8, side, 0, this.wayAt),
          on = this.world.cab.mode === TOUR && T.mode[0] === 0
        if (on) T.onWay(0, v * t, this.pt)
        else {
          this.pt[0] = this.cx + c * v * t
          this.pt[1] = this.cy + s * v * t
          this.pt[2] = this.cz
          this.pt[3] = this.ch
        }
        const a = Math.cos(this.pt[3]),
          b = Math.sin(this.pt[3]),
          x = this.pt[0] + a * o[0] - b * o[1],
          y = this.pt[1] + b * o[0] + a * o[1]
        if (Math.abs(o[1]) > 1 && this.solid.at(x, y, this.pt[2] + o[2], 0.35)) ok = false
        for (let i = 1; ok && i < T.X.length; i++) {
          const h = T.H[i],
            dx = T.X[i] + Math.cos(h) * T.v[i] * t - x,
            dy = T.Y[i] + Math.sin(h) * T.v[i] * t - y
          if (dx * dx + dy * dy > 25 || Math.abs(T.Z[i] - this.pt[2]) > 3) continue
          const f = dx * Math.cos(h) + dy * Math.sin(h),
            l = dy * Math.cos(h) - dx * Math.sin(h)
          if (Math.abs(f) < 3.4 && Math.abs(l) < 1.5) ok = false
        }
      }
      if (ok) return side
    }
    return 0
  }
  private stepOut(dir: number, side: number): void {
    this.door = { dir, t: dir > 0 ? 0 : 1, side, turn: 0, tilt: 0 }
    if (dir > 0) {
      const a = Math.atan2(this.ly - this.ey, this.lx - this.ex),
        p = Math.atan2(this.lz - this.ez, Math.hypot(this.lx - this.ex, this.ly - this.ey))
      this.door.turn = wrap(a - this.ch)
      this.door.tilt = p - seatLook(this.aspect, this.foot).pitch - this.cn
      this.base = 'behind'
      this.first = true
    }
  }
  /** The picture on that way: the curve beside the cab goes over into the picture behind it, which is already running. */
  private stepping_(dt: number): void {
    const D = this.door!,
      seat = seatLook(this.aspect, this.foot)
    D.t += (D.dir * dt) / LONG
    if (D.t <= 0 && D.dir < 0) {
      this.door = null
      this.base = 'seat'
      this.first = true
      this.pose(0)
      return
    }
    if (D.t >= 1 && D.dir > 0) {
      this.door = null
      return
    }
    const o = way(D.t, D.side, seat.pitch, this.wayAt),
      w = over(D.t),
      hold = D.dir > 0 || D.t < 0.4 ? 1 - soft(Math.min(1, D.t / 0.4)) : 0,
      n = Math.cos(this.cn),
      u = Math.sin(this.cn),
      c = Math.cos(this.ch),
      s = Math.sin(this.ch),
      f = o[0] * n - o[2] * u,
      z = this.cz + o[0] * u + o[2] * n,
      x = this.cx + c * f - s * o[1],
      y = this.cy + s * f + c * o[1],
      a = this.ch + o[3] + D.turn * hold,
      p = o[4] + this.cn + D.tilt * hold,
      dx = this.lx - this.ex,
      dy = this.ly - this.ey,
      a1 = Math.atan2(dy, dx),
      p1 = Math.atan2(this.lz - this.ez, Math.hypot(dx, dy)),
      h = a + wrap(a1 - a) * w,
      q = p + (p1 - p) * w
    this.ex = x + (this.ex - x) * w
    this.ey = y + (this.ey - y) * w
    this.ez = z + (this.ez - z) * w
    this.lx = this.ex + Math.cos(h) * 8
    this.ly = this.ey + Math.sin(h) * 8
    this.lz = this.ez + Math.tan(q) * 8
    const k = soft(clamp((D.t - 0.12) / 0.6, 0, 1))
    this.fov = Math.exp(Math.log(seat.fov) + (Math.log(this.fov) - Math.log(seat.fov)) * k)
  }
  setFilm(on: boolean): void {
    if (on === this.film) return
    this.film = on
    const go = (): void => {
      if (!on) this.base = this.view
      this.rolling = on
      if (on) this.filmView = 'behind'
      this.cut()
    }
    if (this.known) this.softly(go)
    else go()
  }
  start(p: Play): void {
    this.play = p
    this.clock = 0
    this.steps = []
    this.flight = null
    this.cut()
  }
  skip(): void {
    if (this.play !== 'tour') {
      if (this.play === 'intro') {
        this.view = this.home = 'seat'
        this.film = this.rolling = false
      }
      this.play = 'tour'
      this.base = this.view
      this.cut()
    }
  }
  /** pictures in which a view that was just changed to must stand before a flight leaves it: else the flight would still begin at the old eye, inside the cab, and go out through the roof */ private stood = 0
  private cut(): void {
    this.door = null
    this.cuts++
    this.first = true
    this.shotAge = 0
  }

  // --- the visitor's hand
  /** Turn the head (seat, street, rocket, film) or go round the cab (behind, wheel, in front) by dragging, in radians. dx: to the right, dy: up. */
  look(dx: number, dy: number): void {
    const v = this.showing
    if (this.visit) {
      this.leave()
      this.free = 0
      return
    }
    if (v === 'bird') return
    if (!this.refused) {
      this.refused = true
      if (v === 'seat') {
        this.wantYaw += this.autoYaw.v
        this.yaw.v += this.autoYaw.v
        this.yaw.d += this.autoYaw.d
        this.wantPit += this.autoPit.v
        this.pit.v += this.autoPit.v
        this.pit.d += this.autoPit.d
      }
      this.autoYaw.set(0)
      this.autoPit.set(0)
    } // the hand comes before the pointing
    const round = this.rounds(v),
      m = v === 'seat' ? 2.5 : 1.7
    this.wantYaw = round ? this.wantYaw - dx : clamp(this.wantYaw + dx, -m, m)
    this.wantPit = round ? clamp(this.wantPit + dy, -1.05, 0.5) : clamp(this.wantPit - dy, -0.5, 0.55)
    this.free = 0 // the world goes with the hand
  }
  /** views in which the hand goes round the cab */ private rounds(v: View): boolean {
    return v === 'behind' || v === 'wheel' || v === 'drone'
  }
  /** Nearer (below 1) or farther in the views from outside; stays as it is until another view is chosen. */
  closer(f: number): void {
    const v = this.showing
    if (this.visit) {
      this.leave()
      return
    }
    if (v === 'bird' || v === 'seat') return
    const round = this.rounds(v)
    this.wantFar = clamp(this.wantFar + Math.log(f), round ? -0.75 : -1.1, round ? 1.35 : 0.3)
    this.free = Math.min(this.free, 1)
  }
  /** Bird's-eye: the ground goes with the hand, point for point; dx, dy in shares of the picture height. dt: seconds since the last time, 0 = no run-out. */
  drag(dx: number, dy: number, dt = 0): void {
    const B = this.bird
    this.own()
    const x = -dx * B.tall,
      y = -dy * B.tall
    B.ox += x
    B.oy += y
    if (dt > 0) {
      const q = Math.min(1, dt * 14)
      B.vx += (x / dt - B.vx) * q
      B.vy += (y / dt - B.vy) * q
    } else B.vx = B.vy = 0
  }
  /** from now on the picture belongs to the visitor */ private own(): void {
    const B = this.bird
    if (B.goal || B.follow) B.zt = 0
    if (B.goal) {
      B.goal = false
      B.wantTall = B.tall
    }
    if (B.follow) B.wantTall = B.tall
    B.follow = false
    B.gx = B.gy = B.gt = 0
  }
  hold(on: boolean): void {
    this.holding = on
    if (on) {
      this.bird.vx = this.bird.vy = 0
      if (this.bird.goal) this.own()
    }
  }
  /** Zoom to the pointer: px, py from the middle in shares of the picture height, up is +. What is under the pointer stays there. */
  zoom(f: number, px: number, py: number): void {
    const B = this.bird,
      going = B.follow || B.goal,
      was = B.wantTall
    this.own()
    B.wantTall = clamp((going ? B.tall : was) * f, B.min, this.widest())
    B.px = px
    B.py = py
    B.ax = B.x + px * B.tall
    B.ay = B.y + py * B.tall
    B.vx = B.vy = 0
  }
  whole(): void {
    if (this.film) this.choose('bird')
    this.view = 'bird'
    this.route('bird')
    const B = this.bird,
      [x, y, t] = this.wholeShot()
    B.follow = false
    B.goal = true
    B.vx = B.vy = B.gx = B.gy = B.gt = 0
    B.toX = x
    B.toY = y
    B.wantTall = t
  }
  /** Middle and height of the picture with the whole city in it. */
  wholeShot(): [number, number, number] {
    if (this.tower() > 0) {
      const [l, r] = this.heart,
        B = this.box,
        t = this.widest()
      return [
        this.inside(
          Math.min(
            (l + r) / 2,
            l + (t * this.aspect) / 2,
          ) /* too narrow for both: the name whole, a little less beside the rocket */,
          B[0],
          B[2],
          (t * this.aspect) / 2,
        ),
        this.level(0, t / 2),
        t,
      ]
    }
    const [a, b, c, d] = this.all,
      t = Math.min(this.widest(), Math.max(d - b, (c - a) / this.aspect)),
      B = this.box
    return [this.inside((a + c) / 2, B[0], B[2], (t * this.aspect) / 2), this.level((b + d) / 2, t / 2), t]
  }
  /** the usual height of the picture: its longer side shows about 150 m */ usual(): number {
    return 150 / Math.max(1, this.aspect)
  }
  /** Upright and narrow: the height at which the heart of the city fits between the sides; 0 = the city is lower than the picture anyway. Above and below, hills and meadow go on. */
  private tower(): number {
    const t = (this.heart[1] - this.heart[0]) / this.aspect
    return t > this.box[3] - this.box[1] ? Math.min(t, 520) : 0
  }
  /** everything the picture from above can ever show, on the picture plane: left, bottom, right, top */ extent(): [
    number,
    number,
    number,
    number,
  ] {
    const b = this.box,
      t = this.widest(),
      w = (t * this.aspect) / 2,
      [x, y] = this.wholeShot(),
      up = t * (this.tower() > 0 ? 0.11 : 0.05),
      cx = (b[0] + b[2]) / 2,
      cy = (b[1] + b[3]) / 2
    return [
      Math.min(b[0], x - w, cx - w) - 4,
      Math.min(b[1], y - t / 2, cy - t / 2) - 4,
      Math.max(b[2], x + w, cx + w) + 4,
      Math.max(b[3] + up, y + t / 2, cy + t / 2 + up) + 4,
    ]
  }
  /** Where the picture from above is going: middle on the picture plane, height. */ goalAt(o: number[]): number[] {
    const B = this.bird,
      t = B.wantTall
    o[2] = t
    if (B.follow) {
      o[0] = B.x
      o[1] = B.y
    } else if (B.goal) {
      o[0] = B.toX
      o[1] = B.toY
    } else {
      o[0] = B.ax + B.ox - B.px * t
      o[1] = B.ay + B.oy - B.py * t
    }
    const b = this.box
    o[0] = this.inside(o[0], b[0], b[2], (t * this.aspect) / 2)
    o[1] = this.level(o[1], t / 2)
    return o
  }
  /** on the way up to the picture from above */ get rising(): boolean {
    return !!this.flight && this.flight.kind === 'up'
  }
  /** 1: the whole height of the city fits in; less: the window is so wide that houses lie at the upper and lower edge */ get fits(): number {
    return this.widest() / (this.tower() || this.box[3] - this.box[1])
  }
  widest(): number {
    return Math.min(this.tower() || this.box[3] - this.box[1], (this.box[2] - this.box[0]) / this.aspect)
  }
  /** up and down; higher than the city: a little more hills above and less meadow below, where the buttons are */ private level(
    v: number,
    h: number,
  ): number {
    const b = this.box,
      up =
        h *
        (this.tower() > 0 ? 0.11 : 0.05) /* the big pin of Pinterest stands clear of the edge */ *
        clamp(((2 * h) / (b[3] - b[1]) - 0.9) * 5, 0, 1)
    return this.inside(v, b[1] + up, b[3] + up, h)
  }
  private inside(v: number, a: number, c: number, h: number): number {
    return a + h > c - h ? (a + c) / 2 : clamp(v, a + h, c - h)
  }
  /** The picture never shows anything beyond the edge of the city. What the zoom holds on to moves along, so nothing springs back later. */
  private keep(): void {
    const B = this.bird,
      b = this.box,
      x = B.x,
      y = B.y
    B.tall = clamp(B.tall, B.min * 0.9, this.widest())
    B.wantTall = Math.min(B.wantTall, this.widest())
    B.x = this.inside(x, b[0], b[2], (B.tall * this.aspect) / 2)
    B.y = this.level(y, B.tall / 2)
    B.ax += B.x - x
    B.ay += B.y - y
  }
  /** Ground point under a place of the bird's-eye picture (px, py as in zoom). */
  ground(px: number, py: number): [number, number] {
    const B = this.bird,
      x = B.x + px * B.tall,
      y = (B.y + py * B.tall) / SIN
    return [x * RX + y * FX, x * RY + y * FY]
  }

  /** Bird's-eye: is the cab under this place of the picture? least = smallest radius, in shares of the picture height */
  /** place of the cab in the picture from above, in picture heights from the middle */
  cabAt(): [number, number] {
    const B = this.bird
    return [
      (this.cx * RX + this.cy * RY - B.x) / B.tall,
      ((this.cx * FX + this.cy * FY) * SIN + (this.cz + 0.7) * COS - B.y) / B.tall,
    ]
  }
  onCab(px: number, py: number, least: number): boolean {
    if (!this.flat) return false
    const B = this.bird,
      [x, y] = this.cabAt()
    return Math.hypot(px - x, py - y) < Math.max(least, 3 / B.tall)
  }

  private resetTrail(): void {
    this.trailN = 0
    const c = Math.cos(this.ch),
      s = Math.sin(this.ch)
    for (let i = 100; i >= 0; i--) this.drop(this.cx - c * i * 0.25, this.cy - s * i * 0.25, this.cz)
  }
  private drop(x: number, y: number, z: number): void {
    const o = (this.trailN % 128) * 3
    this.trail[o] = x
    this.trail[o + 1] = y
    this.trail[o + 2] = z
    this.trailN++
  }
  /** The place where the cab was d metres ago. */
  private past(d: number): void {
    const last = (this.trailN - 1) % 128,
      rest = Math.hypot(this.cx - this.trail[last * 3], this.cy - this.trail[last * 3 + 1]),
      f = Math.max(0, (d - rest) / 0.25),
      i = Math.floor(f),
      t = f - i,
      a = ((((this.trailN - 1 - i) % 128) + 128) % 128) * 3,
      b = ((((this.trailN - 2 - i) % 128) + 128) % 128) * 3,
      T = this.trail
    if (d <= rest) {
      this.pt[0] = this.cx
      this.pt[1] = this.cy
      this.pt[2] = this.cz
      return
    }
    for (let k = 0; k < 3; k++) this.pt[k] = T[a + k] + (T[b + k] - T[a + k]) * t
  }
  /** dt: seconds of the picture. The pose of the cab is taken between the last two steps, so nothing stutters. */
  update(dt: number): void {
    const w = this.world,
      T = w.traffic,
      k = w.blend
    this.cx = T.PX[0] + (T.X[0] - T.PX[0]) * k
    this.cy = T.PY[0] + (T.Y[0] - T.PY[0]) * k
    this.cz = T.PZ[0] + (T.Z[0] - T.PZ[0]) * k + this.top(this.cx, this.cy)
    this.ch = T.PH[0] + (T.H[0] - T.PH[0]) * k
    this.cn = T.PN[0] + (T.N[0] - T.PN[0]) * k
    this.snap = false
    if (this.pausing > 0 && !this.first) {
      this.pausing -= dt
      if (this.loaded() || this.pausing <= 0 || !this.visit) this.pausing = 0
      this.ghost = 1
      this.ghostFor = GHOST
    } else if (this.ghostFor > 0) {
      this.ghostFor = Math.max(0, this.ghostFor - dt)
      this.ghost = soft(this.ghostFor / GHOST)
    } else this.ghost = 0
    const o = ((this.trailN - 1) % 128) * 3,
      gone = Math.hypot(this.cx - this.trail[o], this.cy - this.trail[o + 1])
    if (gone > 6) {
      // the cab stands somewhere else all at once
      const sky = this.showing === 'bird' && !this.rolling && !this.flight
      if (this.play === 'tour' && this.known && !sky && !this.taken) {
        this.copy()
        return
      }
      this.resetTrail()
      if (!sky || this.play !== 'tour') {
        this.first = true
        this.cuts++
        this.flight = null
        if (this.steps[0] && 'fly' in this.steps[0]) this.steps.shift()
      } else if (!this.flight && !this.steps.length && this.bird.follow) this.steps = [{ fly: 'bird' }]
    } else {
      const n = Math.floor(gone / 0.25)
      if (n) {
        const x = this.trail[o],
          y = this.trail[o + 1],
          z = this.trail[o + 2]
        for (let i = 1; i <= n; i++) {
          const q = (i * 0.25) / gone
          this.drop(x + (this.cx - x) * q, y + (this.cy - y) * q, z + (this.cz - z) * q)
        }
      }
    }
    const head = this.steps[0]
    if (head && 'act' in head) {
      if (!this.taken && this.known) {
        this.copy()
        return
      }
      this.steps.shift()
      this.flight = null
      head.act()
      this.stood = this.steps.length ? 2 : 0
    } else if (this.stood > 0) this.stood--
    this.taken = false
    this.shotAge += dt
    if (this.play !== 'tour') this.clock += dt
    if (this.play === 'intro') {
      this.intro()
      this.note(dt)
      return
    }
    if (this.play === 'reel') {
      this.reelView()
      this.note(dt)
      return
    }
    this.visiting(dt)
    if (this.rolling) this.direct()
    const next = this.steps[0]
    if (next && 'fly' in next && !this.flight && !this.stood) {
      this.base = next.fly
      this.first = true
      this.pose(dt)
      this.plan()
      if (!this.flight) {
        this.steps[0] = { act: () => this.cut() }
        this.put(this.now)
        return
      } // no free way: a fade instead
    } else {
      this.pose(dt)
      if (this.steps.length || this.rolling) this.door = null
      else if (this.door) this.stepping_(dt)
    }
    if (this.flight) {
      const f = this.flight
      f.t += dt
      if (f.t >= f.time) {
        this.flight = null
        this.steps.shift()
      } else {
        const gx = this.ex,
          gy = this.ey,
          gz = this.ez,
          S = f.at(f.t, this.look0(), this.cx, this.cy, this.ch)
        {
          /* near enough to the picture from above: from here on, or until here, it is that picture, which costs next to nothing, and the small rest of the turn is a dissolve in the middle of the movement */ const like =
              this.alike(S),
            want = f.kind === 'up' ? this.laid || like || this.level_ : f.kind === 'down' && this.laid && like
          if (want !== this.laid) {
            if (this.laid || f.t > 0.1 || (this.level_ && f.kind === 'up')) {
              f.t -= dt
              this.copy()
              this.put(this.now)
              this.note(dt)
              this.laid = want
              return
            }
            this.laid = want
          }
        }
        this.put(S)
        if (this.leaving && Math.hypot(this.ex - this.left[0], this.ey - this.left[1], this.ez - this.left[2]) > 3) {
          this.leaving = false
          this.aloft = true
        }
        if (f.kind === 'down' && this.ez < 12 && Math.hypot(this.ex - gx, this.ey - gy, this.ez - gz) < 4)
          this.aloft = false /* almost there: from here on the lists of the street hold */
        if (this.ez < 75 && this.solid.at(this.ex, this.ey, this.ez, 0.4)) {
          this.flight = null
          this.steps[0] = { act: () => this.cut() }
          this.put(this.now)
          return
        }
      }
    } // somebody steers another way than thought: a fade before a wall is touched
    this.note(dt)
    this.first = false
  }
  /** Is a place in the picture, near enough to be worth it (320 m; from above always), and not behind a house? own: what stands within so many metres of it is its own and hides nothing */
  has(x: number, y: number, z: number, own = 40): boolean {
    const dx = x - this.lx,
      dy = y - this.ly,
      dz = z - this.lz
    if (this.flat)
      return (
        Math.abs(dx * RX + dy * RY) < this.tall * this.aspect * 0.48 &&
        Math.abs((dx * FX + dy * FY) * SIN + dz * COS) < this.tall * 0.48
      )
    const ax = this.lx - this.ex,
      ay = this.ly - this.ey,
      az = this.lz - this.ez,
      n = Math.hypot(ax, ay, az),
      h = Math.hypot(ax, ay),
      bx = x - this.ex,
      by = y - this.ey,
      bz = z - this.ez,
      deep = (bx * ax + by * ay + bz * az) / n,
      t = Math.tan(this.fov / 2) * deep,
      side = (bx * ay - by * ax) / h,
      up = (-bx * ax * az - by * ay * az + bz * h * h) / (n * h)
    return (
      deep > 8 &&
      deep < 320 &&
      Math.abs(side) < t * this.aspect * 0.95 &&
      Math.abs(up) < t * 0.95 &&
      (k =>
        k <= 0 || this.solid.clear(this.ex, this.ey, this.ez, this.ex + bx * k, this.ey + by * k, this.ez + bz * k))(
        1 - own / Math.hypot(bx, by, bz),
      )
    )
  }
  /** Seen from above, and that will last for a moment: only then may be left out what this one picture can never show. */ get square(): boolean {
    return this.flat && (!this.flight || this.flight.holds(this.flight.t + 0.4))
  }
  /** 0: calm, 1: in the middle of a flight, when everything rushes by and nobody sees a fine point */ get rush(): number {
    const f = this.flight
    return f ? clamp(Math.min(f.t, f.time - f.t) / 0.35, 0, 1) : 0
  }
  private taken = false
  /** Keeps the last picture for one more moment, so that it can be copied and faded out over the new one. */
  private copy(): void {
    this.taken = true
    this.snap = true
    this.ghost = 1
    this.ghostFor = GHOST
  }
  /** The present picture as a shot. */
  private look0(): Float64Array {
    return toShot(this.ex, this.ey, this.ez, this.lx, this.ly, this.lz, this.fov, this.flat ? this.tall : 0, this.goal)
  }
  /** a way up from a stop, where the camera looks level or upwards: half the city would be in the picture at once, so the dissolve comes at the very beginning */ private level_ = false
  /** this flight shows the kept picture from above now */ private laid = false
  private alike(s: Float64Array): boolean {
    return Math.abs(wrap(s[3] - DOWN[0])) < 0.2 && Math.abs(s[4] - DOWN[1]) < 0.16 && s[6] < Math.log(0.45)
  }
  private put(s: Float64Array): void {
    if (
      (this.flight && this.laid) ||
      (this.aloft &&
        Math.abs(s[6] - Math.log(NARROW)) < 1e-6 &&
        Math.abs(wrap(s[3] - DOWN[0])) < 1e-5 &&
        Math.abs(s[4] - DOWN[1]) < 1e-5)
    ) {
      this.flat = true
      this.tall = Math.exp(s[5])
      this.lx = s[0]
      this.ly = s[1]
      this.lz = s[2]
      this.ex = s[0] - FX * COS * 300
      this.ey = s[1] - FY * COS * 300
      this.ez = s[2] + SIN * 300
      return
    }
    /* still the picture from above */ const e = eye(s, this.spot)
    this.flat = false
    this.ex = e[0]
    this.ey = e[1]
    this.ez = this.flight ? Math.max(e[2], 0.55) : e[2]
    this.lx = s[0]
    this.ly = s[1]
    this.lz = s[2]
    this.fov = Math.exp(s[6])
  }
  /** Remembers what is shown and how fast it changes: a flight that starts now goes on from there. */
  private cabWas = { x: 0, y: 0, h: 0 }
  private note(dt: number): void {
    const K = this.cabWas
    K.x = this.cx
    K.y = this.cy
    K.h = this.ch
    this.flat0 = this.flat
    const n = this.look0(),
      w = this.was
    w.set(this.now)
    this.now.set(n)
    if (dt > 0)
      for (let i = 0; i < n.length; i++)
        this.speed[i] = this.known && this.cutsWas === this.cuts ? (i === 3 ? wrap(n[3] - w[3]) : n[i] - w[i]) / dt : 0
    this.cutsWas = this.cuts
    this.known = true
  }
  private flat0 = false
  private cutsWas = -1
  private inAir = false
  /** Looks for a free way from the present picture to the one the new view wants: straight, or over the roofs. Finds none: no flight, a fade instead. */
  /** a way up begins: as long as the eye is still near its old place, the lists of the street hold */ private leaving = false
  private left = new Float64Array(3)
  private plan(): void {
    const w = this.world,
      C = w.cab,
      T = w.traffic,
      to = this.look0().slice(),
      from = this.now,
      sky = from[6] < Math.log(NARROW * 1.3),
      F = new Flight(
        from,
        to,
        sky || this.inAir ? this.speed : null,
        this
          .cabWas /* where the cab stood in the picture the flight starts from: with its present place the eye would stand still for one picture */,
        !sky && !this.inAir,
      ),
      P = new Float64Array(4),
      e = this.spot,
      bird = this.base === 'bird',
      c0 = Math.cos(this.ch),
      s0 = Math.sin(this.ch),
      dx = to[0] - this.cx,
      dy = to[1] - this.cy,
      there = shot(),
      last = shot()
    let best = 1e9,
      lift = 0,
      rush = 0
    for (const q of [0, 0.3, 0.6, 0.9, 1.15]) {
      F.lift = q
      F.reset()
      let cost = q * 0.5,
        fast = 0
      for (let i = 1, n = Math.ceil(F.time * 60); i < n && cost < best; i++) {
        const t = (F.time * i) / n,
          d =
            C.mode === TOUR
              ? C.speed * t +
                1.5 * Math.min(t, Math.max(0, 16 - C.speed) / 3) ** 2 +
                Math.max(0, t - Math.max(0, 16 - C.speed) / 3) *
                  Math.max(0, 16 - C.speed) /* it speeds up again after a slow street */
              : C.speed * t
        if (C.mode === TOUR && T.mode[0] === 0) T.onWay(0, d, P)
        else {
          P[0] = this.cx + c0 * d
          P[1] = this.cy + s0 * d
          P[2] = this.cz
          P[3] = this.ch
        } // where the cab will be
        there.set(to)
        if (!bird && this.base !== 'visit') {
          const a = P[3] - this.ch,
            c = Math.cos(a),
            s = Math.sin(a)
          there[0] = P[0] + dx * c - dy * s
          there[1] = P[1] + dx * s + dy * c
          there[2] += P[2] - this.cz
          there[3] += a
        }
        const S = F.at(t, there, P[0], P[1], P[3])
        if (i > 1)
          fast = Math.max(
            fast,
            ((runs(last, S) / 1.3) * n) / F.time,
            ((Math.hypot(S[0] - last[0], S[1] - last[1], S[2] - last[2]) / Math.exp(S[5]) +
              0.35 * Math.abs(S[5] - last[5]) +
              0.3 * Math.hypot(wrap(S[3] - last[3]), S[4] - last[4])) *
              n) /
              F.time,
          )
        last.set(S)
        eye(S, e)
        if (e[2] < 75 && this.solid.at(e[0], e[1], e[2], 1)) cost += 100
        else if (
          !bird &&
          this.base !== 'visit' &&
          i % 4 === 0 &&
          i > n * 0.4 &&
          e[2] < 60 &&
          !this.solid.clear(e[0], e[1], e[2], P[0], P[1], P[2] + 1.6)
        )
          cost += 0.12
      }
      cost +=
        Math.max(0, (fast * F.time) / 2.95 / CALM - 1.1) *
        0.8 /* a way that would rush by even at the longest time loses against a calmer one */
      if (cost < best) {
        best = cost
        lift = q
        rush = fast
      }
    }
    F.lift = lift
    F.reset()
    F.slow(rush / CALM)
    this.flight = best < 100 ? F : null
    this.level_ = bird && !sky && this.now[4] < 0.05
    this.laid = !!this.flight && this.now[6] < Math.log(NARROW * 1.0001) && this.flat0
    this.leaving = bird && !sky && !this.inAir
    if (this.leaving) eye(this.now, this.left)
    this.aloft = sky || (bird && !this.leaving) || (this.inAir && this.aloft)
    this.inAir = true
  }
  /** The view as it is without any flight. */
  private pose(dt: number): void {
    if (!this.flight && !(this.steps[0] && 'fly' in this.steps[0])) this.inAir = this.aloft = false
    const v = this.showing
    if (v === 'visit') {
      if (this.visit) this.visitView()
      else this.put(this.now)
      return
    }
    this.handle(v, dt)
    if (v === 'bird') this.birdView(dt)
    else if (v === 'rocket') {
      const o = this.roc
      if (!this.rocket || !this.rocket(o, this.aspect < 1)) {
        if (this.view === 'rocket') this.choose(this.home)
        return
      }
      this.flat = false
      ;[this.ex, this.ey, this.ez, this.lx, this.ly, this.lz] = o
      this.fov = this.lens(o[6])
    } else {
      this.flat = false
      if (v === 'street') this.streetView(dt)
      else this.cabView(v, dt)
    }
    if (v !== 'bird' && v !== 'seat') this.byHand(v, dt)
  }
  /** At a stop the head turns gently to the company, a little upwards, and back when the cab goes on. */
  private showTo(h: number, dt: number): void {
    const o = this.pointed,
      on =
        !!this.point &&
        this.point(this.cx + Math.cos(this.ch) * SEAT.x, this.cy + Math.sin(this.ch) * SEAT.x, this.cz + SEAT.z, o)
    if (!on) {
      if (this.free > 3) this.refused = false
    }
    const go = on && !this.refused
    this.autoYaw.to(go ? clamp(wrap(o[0] - h), -1.45, 1.45) : 0, 1.9, dt)
    this.autoPit.to(go ? clamp(o[1], -0.05, 0.5) : 0, 1.9, dt)
  }
  /** The hand's turn, tilt and distance, softened. After some seconds without a hand the view goes gently back. */
  private handle(v: View, dt: number): void {
    if (v !== this.handOf) {
      this.handOf = v
      this.wantYaw = this.wantPit = this.wantFar = 0
      this.yaw.set(0)
      this.pit.set(0)
      this.far.set(0)
      this.reach.set(1)
      this.free = 9
      this.autoYaw.set(0)
      this.autoPit.set(0)
    }
    if (this.holding) this.free = Math.min(this.free, 0)
    else this.free += dt
    if (this.free > 3 && this.free - dt <= 3) {
      const k = Math.round(this.wantYaw / (2 * Math.PI)) * 2 * Math.PI
      this.wantYaw -= k
      this.yaw.v -= k
    } // the short way back
    if (this.free > 3) {
      const q = Math.exp(-dt * 1.1 * Math.min(1, (this.free - 3) / 0.8))
      this.wantYaw *= q
      this.wantPit *= q
      if (Math.abs(this.wantYaw) + Math.abs(this.wantPit) < 1e-4) this.wantYaw = this.wantPit = 0
    }
    this.yaw.to(this.wantYaw, 16, dt)
    this.pit.to(this.wantPit, 16, dt)
    this.far.to(this.wantFar, 11, dt)
  }
  /** Turns the finished picture by what the hand wants: round the cab, or the head of a standing camera. */
  private byHand(v: View, dt: number): void {
    const a = this.yaw.v,
      p = this.pit.v,
      f = this.far.v
    if (Math.abs(a) + Math.abs(p) + Math.abs(f) < 1e-4) {
      this.reach.set(1)
      return
    }
    if (!this.rounds(v)) {
      const dx = this.lx - this.ex,
        dy = this.ly - this.ey,
        h = Math.atan2(dy, dx) + a,
        d = Math.hypot(dx, dy),
        q = clamp(Math.atan2(this.lz - this.ez, d) + p, -1.4, 1.2)
      this.lx = this.ex + Math.cos(h) * d
      this.ly = this.ey + Math.sin(h) * d
      this.lz = this.ez + Math.tan(q) * d
      this.fov = clamp(this.fov * Math.exp(f), 0.06, 1.75)
      return
    }
    const X = this.cx,
      Y = this.cy,
      Z = this.cz + 1.05,
      c = Math.cos(a),
      s = Math.sin(a),
      k = soft((Math.abs(a) + Math.abs(p) + Math.abs(f)) / 0.7),
      ex = this.ex - X,
      ey = this.ey - Y,
      ez = this.ez - Z,
      n = v === 'wheel' ? 1 : 1 - k,
      tx = (this.lx - X) * n,
      ty = (this.ly - Y) * n,
      tz = (this.lz - Z) * n
    const h = Math.atan2(ey * c + ex * s, ex * c - ey * s),
      flat = Math.hypot(ex, ey),
      d0 = Math.hypot(flat, ez),
      d = (d0 + (Math.max(d0, 5.4) - d0) * k) * Math.exp(f),
      up = clamp(Math.atan2(ez, flat) - p, Math.min(Math.atan2(ez, flat), -0.02), 1.35),
      hx = Math.cos(h) * Math.cos(up),
      hy = Math.sin(h) * Math.cos(up),
      hz = Math.sin(up)
    // nothing may be between the camera and the cab but trees, and the camera is never inside anything
    let free = d
    for (let q = 2.4; q <= d + 0.01; q += 0.35) {
      const w = this.solid.at(X + hx * q, Y + hy * q, Math.max(Z + hz * q, 0.3), 0.45)
      if (w && !w.startsWith('tree ')) {
        free = Math.max(2.3, q - 0.5)
        break
      }
    }
    while (free > 2.4 && this.solid.at(X + hx * free, Y + hy * free, Math.max(Z + hz * free, 0.3), 0.3)) free -= 0.25
    const room = free / d
    let r = this.reach.to(room, room < this.reach.v ? 9 : 3, dt),
      low = 0
    const hit = (q: number, z: number): boolean => this.solid.at(X + hx * d * q, Y + hy * d * q, z, 0.12) !== '',
      up0 = (q: number): number => Math.max(Z + hz * d * q, this.cz + 0.32)
    if (hit(r, up0(r))) {
      const from = r
      while (r * d > 2.4 && hit(r, up0(r))) r -= 0.2 / d
      if (hit(r, up0(r))) {
        r = from
        for (low = 1.3; low > 0.5 && hit(r, this.cz + low); low -= 0.2);
        if (hit(r, this.cz + low)) r = 2.4 / d
      }
      this.reach.set(r)
    }
    this.ex = X + hx * d * r
    this.ey = Y + hy * d * r
    this.ez = low ? this.cz + low : up0(r)
    this.lx = X + tx * c - ty * s
    this.ly = Y + tx * s + ty * c
    this.lz = Z + tz
  }
  /** far away (after a drag or a jump) the picture comes back quickly but not in a rush */
  private lead(d: number): number {
    return clamp(d, -60, 60)
  }
  private birdView(dt: number): void {
    const B = this.bird,
      b = this.box
    this.flat = true
    const h = Math.min(dt, 0.1),
      spring = (w: number, x: number, y: number): void => {
        const e = 1 / (1 + 2 * w * h + w * w * h * h)
        B.gx = (B.gx + w * w * h * x) * e
        B.gy = (B.gy + w * w * h * y) * e
        B.x += B.gx * h
        B.y += B.gy * h
      }
    if (B.follow || B.goal) B.ox = B.oy = B.fx = B.fy = 0
    if (B.follow) {
      const x = this.cx * RX + this.cy * RY,
        y = (this.cx * FX + this.cy * FY) * SIN + this.cz * COS
      if (this.first) {
        B.x = x
        B.y = y
        B.tall = B.wantTall
        B.gx = B.gy = 0
      } else {
        spring(2, this.lead(x - B.x), this.lead(y - B.y))
        B.tall += (B.wantTall - B.tall) * (1 - Math.exp(-h * 9))
      }
    } // softly after the cab: it may run a little ahead, the picture never jerks
    else if (B.goal) {
      if (this.first) {
        B.x = B.toX
        B.y = B.toY
        B.tall = B.wantTall
      } else {
        const w = 3.4,
          e = 1 / (1 + 2 * w * h + w * w * h * h),
          l = Math.log(B.wantTall / B.tall)
        B.gt = (B.gt + w * w * h * l) * e
        B.tall *= Math.exp(B.gt * h)
        spring(w, B.toX - B.x, B.toY - B.y)
      }
    } else {
      if (!this.holding && (B.vx || B.vy)) {
        // a short soft run-out that is over before the edge of the city
        const q = Math.exp(-h * 4.2),
          W = (B.tall * this.aspect) / 2,
          H = B.tall / 2,
          brake = (v: number, at: number, lo: number, hi: number): number =>
            clamp(v, -Math.max(0, at - lo) * 7, Math.max(0, hi - at) * 7)
        B.vx = brake(B.vx, B.x + B.ox, b[0] + W, b[2] - W)
        B.vy = brake(B.vy, B.y + B.oy, b[1] + H, b[3] - H)
        const x = (B.vx * (1 - q)) / 4.2,
          y = (B.vy * (1 - q)) / 4.2
        B.ox += x
        B.oy += y
        B.vx *= q
        B.vy *= q
        if (Math.hypot(B.vx, B.vy) < B.tall * 0.004) B.vx = B.vy = 0
      }
      if (B.ox || B.oy || B.fx || B.fy) {
        // the picture goes after the hand by the time, not by the events, and no further than the edge
        const k = this.grip,
          e = Math.exp(-k * h),
          W = (B.tall * this.aspect) / 2,
          H = B.tall / 2
        B.ox = this.inside(B.x + B.ox, b[0], b[2], W) - B.x
        B.oy = this.level(B.y + B.oy, H) - B.y
        const p = (B.fx - k * B.ox) * h,
          q = (B.fy - k * B.oy) * h,
          x = B.ox + (p - B.ox) * e,
          y = B.oy + (q - B.oy) * e
        B.fx = (B.fx - k * p) * e
        B.fy = (B.fy - k * q) * e
        B.ox -= x
        B.oy -= y
        B.x += x
        B.y += y
        B.ax += x
        B.ay += y
        if (Math.hypot(B.ox, B.oy) < B.tall * 1e-6 && Math.hypot(B.fx, B.fy) < B.tall * 5e-5) {
          B.x += B.ox
          B.y += B.oy
          B.ax += B.ox
          B.ay += B.oy
          B.ox = B.oy = B.fx = B.fy = 0
        }
      }
      if (Math.abs(B.wantTall - B.tall) > B.tall * 1e-5 || Math.abs(B.zt) > 1e-4) {
        if (this.first) {
          B.tall = B.wantTall
          B.zt = 0
        } else {
          const w = 17,
            e = 1 / (1 + 2 * w * h + w * w * h * h)
          B.zt = (B.zt + w * w * h * Math.log(B.wantTall / B.tall)) * e
          B.tall *= Math.exp(B.zt * h)
        }
        B.x = B.ax - B.px * B.tall
        B.y = B.ay - B.py * B.tall
      }
    }
    this.keep()
    this.plane(B.x, B.y, B.tall)
  }
  /** Sets the flat camera to a middle on the picture plane. */
  private plane(x: number, y: number, tall: number): void {
    const g = y / SIN
    this.lx = x * RX + g * FX
    this.ly = x * RY + g * FY
    this.lz = 0
    this.ex = this.lx - FX * COS * 300
    this.ey = this.ly - FY * COS * 300
    this.ez = SIN * 300
    this.tall = tall
    this.flat = true
  }

  private lens(mm: number): number {
    const t = 18 / mm
    return 2 * Math.atan(this.aspect >= 1 ? t / (16 / 9) : (t * 0.55) / this.aspect)
  }
  private cabView(v: View, dt: number): void {
    const w = this.world,
      C = w.cab,
      T = w.traffic,
      c = Math.cos(this.ch),
      s = Math.sin(this.ch),
      first = this.first
    let x: number,
      y: number,
      z: number,
      tx: number,
      ty: number,
      tz: number,
      fov = this.lens(24),
      max = 0.75
    // the way ahead: known on the tour, straight on while the visitor steers
    const ahead = (d: number): void => {
      if (C.mode === TOUR && T.mode[0] === 0) {
        T.onWay(0, d, this.pt)
        const q = C.sideAt(d) /* on its own line, not on the middle of the lane */,
          a = this.pt[3]
        this.pt[0] += Math.sin(a) * q
        this.pt[1] -= Math.cos(a) * q
        this.pt[0] -= T.X[0] - this.cx
        this.pt[1] -= T.Y[0] - this.cy
      } else {
        this.pt[0] = this.cx + c * d
        this.pt[1] = this.cy + s * d
        this.pt[2] = this.cz
      }
    }
    if (v === 'seat') {
      ahead(6)
      const lead = clamp(wrap(Math.atan2(this.pt[1] - this.cy, this.pt[0] - this.cx) - this.ch), -0.35, 0.35),
        h = first ? (this.head.set(this.ch), this.ch) : this.head.to(this.ch + lead * 0.8, 5, dt)
      this.showTo(h, dt)
      const y0 = this.yaw.v + this.autoYaw.v,
        p0 = this.pit.v + this.autoPit.v,
        a = h + y0
      const q = seatLook(this.aspect, this.foot),
        n = Math.cos(this.cn),
        u = Math.sin(this.cn),
        sx = SEAT.x * n - SEAT.z * u
      x = this.cx + c * sx
      y = this.cy + s * sx
      z = this.cz + SEAT.x * u + SEAT.z * n
      tx = x + Math.cos(a) * 10
      ty = y + Math.sin(a) * 10
      tz = z + Math.tan(clamp(p0 + q.pitch + this.cn, -1, 1)) * 10
      fov = q.fov
      max = 9
    } else if (v === 'wheel') {
      const h = first ? (this.head.set(this.ch), this.ch) : this.head.to(this.ch, 6, dt),
        a = Math.cos(h),
        b = Math.sin(h)
      x = this.cx + a * -2.1 - b * 1.62
      y = this.cy + b * -2.1 + a * 1.62
      z = this.cz + 0.52 - 2.1 * Math.tan(this.cn)
      tx = x + a * 8 + b * 0.75
      ty = y + b * 8 - a * 0.75
      tz = z + 0.55 + 8 * Math.tan(this.cn)
      fov = this.lens(21)
      max = 2
    } else if (v === 'behind') {
      this.past(7.4)
      x = this.pt[0]
      y = this.pt[1]
      z = this.pt[2] + 3
      ahead(4.5)
      tx = (this.pt[0] + this.cx) / 2
      ty = (this.pt[1] + this.cy) / 2
      tz =
        this.cz +
        1.1 +
        2.2 * clamp((1 - this.aspect) / 0.4, 0, 1) /* upright: the cab in the lower part, houses and sky above it */
      fov = this.lens(25)
    } else {
      const lag =
        (C.speed * 2) /
        4.5 /* what the soft arm stays behind at this speed: without it the cab drives in under the drone */
      if (first) {
        ahead(12.5)
        const x1 = this.pt[0],
          y1 = this.pt[1]
        ahead(11.5)
        this.eX.set(this.pt[0])
        this.eY.set(this.pt[1])
        this.eZ.set(this.pt[2] + 4.4)
        this.eX.d = (x1 - this.pt[0]) * C.speed
        this.eY.d = (y1 - this.pt[1]) * C.speed
      }
      ahead(11.5 + lag)
      let px = this.pt[0],
        py = this.pt[1],
        pz = this.pt[2] + 4.4
      const F = w.net.field
      for (let i = 0; i < 6; i++) {
        const d = F.at(px, py)
        if (d > 1.2) break
        const gx = F.at(px + 0.6, py) - F.at(px - 0.6, py),
          gy = F.at(px, py + 0.6) - F.at(px, py - 0.6),
          g = Math.hypot(gx, gy)
        if (g < 0.05) {
          px += (this.cx - px) * 0.25
          py += (this.cy - py) * 0.25
        } else {
          px += (gx / g) * Math.min(1.5, 1.2 - d)
          py += (gy / g) * Math.min(1.5, 1.2 - d)
        }
      }
      x = this.eX.to(px, 4.5, dt)
      y = this.eY.to(py, 4.5, dt)
      z = this.eZ.to(pz, 2.6, dt)
      tx = this.cx
      ty = this.cy
      tz = this.cz + 0.8
      fov = this.lens(26)
    }
    if (v === 'behind') {
      if (first) {
        this.eX.set(x)
        this.eY.set(y)
        this.eZ.set(z)
      }
      x = this.eX.to(x, 9, dt)
      y = this.eY.to(y, 9, dt)
      z = this.eZ.to(z, 6, dt)
    }
    this.aim(x, y, z, tx, ty, tz, fov, max, dt)
  }
  /** Looks at a point, but never turns faster than `max` radians a second (nobody should get sick). */
  private aim(
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
    fov: number,
    max: number,
    dt: number,
  ): void {
    const a = Math.atan2(ty - y, tx - x),
      d = Math.max(0.5, Math.hypot(tx - x, ty - y)),
      p = Math.atan2(tz - z, d)
    let h = a,
      q = p
    if (this.first) {
      this.yawOut.set(a)
      this.pitOut.set(p)
    } else {
      const was = this.yawOut.v
      h = max > 8 ? a : this.yawOut.to(a, 8, dt)
      const step = wrap(h - was),
        lim = max * dt
      if (Math.abs(step) > lim) {
        h = was + Math.sign(step) * lim
      }
      this.yawOut.v = h
      if (max > 8) this.yawOut.d = 0
      else this.yawOut.d = clamp(this.yawOut.d, -max, max)
      q = this.pitOut.to(p, max > 8 ? 20 : 8, dt)
    }
    this.ex = x
    this.ey = y
    this.ez = z
    this.lx = x + Math.cos(h) * d
    this.ly = y + Math.sin(h) * d
    this.lz = z + Math.tan(q) * d
    this.fov = fov
  }
  /** Seconds during which street camera i will see the cab from now on, looking along its known way. */
  private sees(i: number): number {
    const w = this.world,
      S = this.seenBy[i],
      v = Math.max(3, w.cab.speed)
    if (w.watch.now < 0 || !S[w.watch.now]) return 0
    let d = 8
    for (let k = 0; k < w.watch.count; k++) {
      if (!w.watch.sure[k]) break
      if (!S[w.watch.next[k]]) return d / v
      d = w.watch.dist[k] + 10
    }
    return d / v
  }
  private pick(): number {
    let b = -1,
      bs = 0
    for (let i = 0; i < this.seenBy.length; i++) {
      if (i === this.shot) continue
      const s =
        Math.min(16, this.sees(i)) -
        Math.hypot(this.shots[i].place[0] - this.cx, this.shots[i].place[1] - this.cy) * 0.02
      if (s > bs) {
        bs = s
        b = i
      }
    }
    return bs > 1 ? b : -1
  }
  private streetView(dt: number): void {
    // stays at least five seconds at one place, then changes when the cab is out of sight: in the film with a cut, otherwise with a soft fade
    if (this.first && !this.placed) this.shot = this.pick()
    else if (!this.first && this.shotAge >= 5 && !this.steps.length && (this.shot < 0 || this.sees(this.shot) === 0)) {
      const n = this.pick()
      if (n >= 0) {
        if (this.rolling) {
          this.shot = n
          this.cut()
        } else
          this.softly(() => {
            this.shot = n
            this.placed = true
            this.cut()
          })
      }
    }
    if (this.first) this.placed = false
    if (this.shot < 0) {
      this.cabView('behind', dt)
      return
    }
    const s = this.shots[this.shot],
      t = s.target
    if (t === 'cab') this.aim(...s.place, this.cx, this.cy, this.cz + 0.9, this.lens(s.lens), 0.7, dt)
    else this.aim(...s.place, ...t, this.lens(s.lens), 0.7, dt)
  }
  /** The film: chooses the next shot, and cuts only while the cab drives calmly. */
  private direct(): void {
    const C = this.world.cab,
      calm = Math.abs(C.yawRate) < 0.1 && Math.abs(this.world.traffic.a[0]) < 0.7 && C.mode !== JUMP
    const lost = this.filmView === 'street' && this.shot >= 0 && this.sees(this.shot) === 0
    if (this.free < 3 || this.shotAge < 5 || !calm || (this.shotAge < 8.5 + ((this.shotNo * 37) % 5) && !lost)) return
    const plan: View[] = ['street', 'drone', 'street', 'wheel', 'street', 'bird', 'behind', 'street', 'seat']
    for (let k = 0; k < plan.length; k++) {
      let v = plan[this.shotNo++ % plan.length]
      if (v === 'street') {
        const i = this.pick()
        if (i < 0 || this.sees(i) < 5.5) continue
      }
      if (v === this.filmView && v !== 'street') continue
      if (v === 'bird') {
        this.bird.follow = true
        this.bird.goal = false
        this.bird.wantTall = 62
      }
      this.filmView = v
      this.cut()
      return
    }
  }
  private frame = [0, 0, 1]
  /** Middle and height of the flat picture t seconds after the start of the opening. */
  private opening(t: number): number[] {
    const [x, y, T] = this.wholeShot(),
      o = this.frame,
      k = 1 - this.grow!.opened(t),
      n = START
    o[2] = T * Math.exp(Math.log(n.size) * k)
    const m = Math.hypot(RX, FX * SIN),
      dx = RX / m,
      dy = (FX * SIN) / m,
      way = Math.min(
        (((1 - n.size) / 2) * T * this.aspect + n.over) / Math.abs(dx),
        (((1 - n.size) / 2) * T + n.over) / Math.abs(dy),
      )
    o[0] = x + dx * way * k
    o[1] = y + dy * way * k
    return o
  }
  /** second of the opening in which a piece of ground (left, bottom, right, top) with what stands on it comes into the picture */
  /** The same for a ball: the way of the opening is worked out once, a hair wider than the picture (what comes in at the edge is on the card more than a second before: Blocks.LEAD). */
  entry(): (x: number, y: number, z: number, r: number) => number {
    const W: number[][] = []
    if (this.grow) for (let t = 0; t < STAND; t += 0.1) W.push([...this.opening(t)])
    const a = this.aspect
    return (x, y, z, r) => {
      const u = x * RX + y * RY,
        v = (x * FX + y * FY) * SIN + z * COS
      for (let i = 0; i < W.length; i++) {
        const [p, q, h] = W[i]
        if (Math.abs(u - p) < h * a * 0.515 + r && Math.abs(v - q) < h * 0.515 + r) return i * 0.1
      }
      return STAND
    }
  }
  enters(r: readonly number[]): number {
    let a = 1e9,
      b = 1e9,
      c = -1e9,
      d = -1e9
    for (let k = 0; k < 8; k++) {
      const px = r[k & 1 ? 2 : 0],
        py = r[k & 2 ? 3 : 1],
        x = px * RX + py * RY,
        y = (px * FX + py * FY) * SIN + (k & 4 ? 30 * COS : 0)
      a = Math.min(a, x)
      b = Math.min(b, y)
      c = Math.max(c, x)
      d = Math.max(d, y)
    }
    if (this.grow)
      for (let t = 0; t < STAND; t += 0.1) {
        const [x, y, h] = this.opening(t),
          w = (h * this.aspect) / 2
        if (a < x + w && c > x - w && b < y + h / 2 && d > y - h / 2) return t
      }
    return STAND
  }
  private intro(): void {
    const G = this.grow
    if (!G) {
      this.skip()
      return
    }
    const t = this.clock
    if (t >= LAND) {
      this.view = this.base = this.home = 'seat'
      this.film = this.rolling = false
      this.play = 'tour'
      this.first = true
      this.pose(0)
      this.first = false
      return
    }
    const seat = seatLook(this.aspect, this.foot)
    // begins near the first houses and opens while the city grows, stands still with the whole city in it, then without a cut down to the cab
    const f = this.opening(t)
    if (t < STAND) {
      this.plane(f[0], f[1], f[2])
      return
    }
    /* reduced motion: no dive and no way round, two soft changes. The cab from the front with its door opening, then the seat */ const quiet =
      this.calm && t > QUIET
    if (this.calm && t > STAND + 0.5 && !quiet) {
      this.softly(() => {
        this.clock = QUIET + 0.01
        this.cuts++
      })
      this.plane(f[0], f[1], f[2])
      return
    }
    if (quiet && t > QUIET + 2.4) this.softly(() => this.skip())
    // down in one curve to behind the cab, round along the kerb to its front, through the open door onto the seat (board.ts)
    const w = ease((t - STAND) / (JOINED - STAND)),
      b = boarding(quiet ? 16.7 : t, this.aspect, seat, this.board),
      c = Math.cos(this.ch),
      s = Math.sin(this.ch),
      d = Math.max(3, Math.hypot(b.f, b.l)),
      h = this.ch + b.yaw
    let ex = this.cx + c * b.f - s * b.l,
      ey = this.cy + s * b.f + c * b.l,
      ez = this.cz + b.z
    let lx = ex + Math.cos(h) * d,
      ly = ey + Math.sin(h) * d,
      lz = ez + Math.tan(b.pitch) * d,
      fov = b.fov
    if (w < 1) {
      // from the picture from above: nearer in the same breath as it turns, tilts and opens its lens
      this.plane(f[0], f[1], f[2])
      const A = toShot(this.ex, this.ey, this.ez, this.lx, this.ly, this.lz, 0, f[2], this.sky),
        B = toShot(ex, ey, ez, lx, ly, lz, fov, 0, this.land),
        z0 = Math.exp(A[5]),
        z1 = Math.exp(B[5]),
        l = A[5] + (B[5] - A[5]) * w,
        k = (z0 - Math.exp(l)) / (z0 - z1),
        turn = ease((t - STAND - 0.25) / (JOINED - STAND - 0.25)),
        a = wrap(B[3] - A[3])
      A[0] += (B[0] - A[0]) * k
      A[1] += (B[1] - A[1]) * k
      A[2] += (B[2] - A[2]) * k
      A[3] += a * turn
      A[4] += (B[4] - A[4]) * turn
      A[5] = l
      A[6] += (B[6] - A[6]) * turn
      if (t < LEAVE) {
        this.lx = A[0]
        this.ly = A[1]
        this.lz = A[2]
        this.ex = A[0] - FX * COS * 300
        this.ey = A[1] - FY * COS * 300
        this.ez = A[2] + SIN * 300
        this.tall = Math.exp(l)
        this.flat = true
        return
      }
      const e = eye(A, this.spot)
      ex = e[0]
      ey = e[1]
      ez = e[2]
      lx = A[0]
      ly = A[1]
      lz = A[2]
      fov = Math.exp(A[6])
    }
    this.flat = false
    this.fov = fov
    this.ex = ex
    this.ey = ey
    this.ez = ez
    this.lx = lx
    this.ly = ly
    this.lz = lz
  }
  private board: Boarding = { f: 0, l: 0, z: 0, yaw: 0, pitch: 0, fov: 0 }
  private sky = shot()
  private land = shot()
  reelIndex = -1
  private reelView(): void {
    let t = this.clock,
      i = 0
    const R = this.reel
    while (i < R.length && t >= R[i].seconds) t -= R[i++].seconds
    if (i >= R.length) {
      this.skip()
      return
    }
    if (i !== this.reelIndex) {
      this.reelIndex = i
      this.cuts++
    }
    const s = R[i],
      up = this.aspect < 1,
      K = up && s.tall ? s.tall : s.key
    this.reelAt = t
    along3(K, t, this.e3, this.l3)
    this.flat = false
    ;[this.ex, this.ey, this.ez] = this.e3
    ;[this.lx, this.ly, this.lz] = this.l3
    this.fov = ((up ? s.fov.upright : s.fov.wide) * Math.PI) / 180
  }
  /** seconds since the present film shot began */ reelAt = 0
  get steering(): boolean {
    return this.world.cab.mode === DRIVE
  }
  /** a place in the cab (ahead, to the left, up) as a place in the city */ aboard(
    f: number,
    l: number,
    z: number,
  ): [number, number, number] {
    const n = Math.cos(this.cn),
      u = Math.sin(this.cn),
      c = Math.cos(this.ch),
      s = Math.sin(this.ch),
      a = f * n - z * u
    return [this.cx + c * a - s * l, this.cy + s * a + c * l, this.cz + f * u + z * n]
  }
  /** where the cab is, for messages */ cab(): string {
    return `${this.cx.toFixed(0)},${this.cy.toFixed(0)}`
  }
}
