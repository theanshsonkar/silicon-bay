import type { World } from '../sim/world.ts'
import type { Rig } from '../cam/rig.ts'
import type { Show } from '../show/show.ts'
import { centroid, wrap } from '../sim/geom.ts'
import { LAND, STAND, TITLE_TO } from '../show/growth.ts'
import { BACK, BACK_HOME, CATCH, COUNT, OFF, SHOW } from '../show/launch.ts'
import { BURN, create, PLACES, type Fetcher, type Place, type Sound } from './sound.ts'
import { Own } from './own.ts'
import { Ground } from './ground.ts'
import { SOUNDS } from '#sounds'
/** Where the sounds lie: a folder next to the page, or inside the page when it is one file. */
const FILES: Fetcher = SOUNDS
/** metres between two joints of the bridge */ const JOINT = 13
/** Joins the city to its sounds: where the ears are, and what has just happened. Silent and without any audio object until the first click on the button. */
export class Ears {
  sound: Sound | null = null
  /** script time of the last picture in ms */ cost = 0
  private w: World
  private s: Show
  private r: Rig
  private runs = 0
  private run = -1
  private flown: number[]
  private poke = -99
  private hooted = -99
  private door = 0
  private down = false
  /** state of the turning light (view/lights.ts) */ blink = 0
  private lit = 0
  private stop = false
  private deck: { x: number[]; y: number[]; s: number[] }[] = []
  private joint = -1
  private all: { id: string; x: number; y: number; z: number; size: number }[] = []
  /** the company in the middle of the picture from above, and since when another one is nearer */ middle:
    string | null = null
  share = 0
  private next = ''
  private since = 0
  private own: Own
  private close = (x: number, y: number): boolean =>
    !!this.sound && Math.hypot(x - this.sound.ear[0], y - this.sound.ear[1], this.sound.ear[2]) < 110
  private files: Fetcher
  constructor(w: World, s: Show, r: Rig, files = FILES) {
    this.own = new Own(w, s)
    this.files = files
    this.w = w
    this.s = s
    this.r = r
    this.flown = s.flocks.map(f => f.made)
    for (const d of w.net.map.roads)
      if (d.points.some(p => (p[2] ?? 0) > 0.3)) {
        const q = { x: [] as number[], y: [] as number[], s: [] as number[] }
        let l = 0
        d.points.forEach((p, i) => {
          if (i) l += Math.hypot(p[0] - d.points[i - 1][0], p[1] - d.points[i - 1][1])
          q.x.push(p[0])
          q.y.push(p[1])
          q.s.push(l)
        })
        this.deck.push(q)
      }
  }
  get on(): boolean {
    return !!this.sound?.wanted
  }
  /** ctx: the one the page has already made; it may still wait for the first touch, then the sound joins in where the city is just then. */
  turn(on: boolean, ctx: AudioContext | null = null): void {
    if (!on) {
      this.sound?.off()
      return
    }
    if (!this.sound) {
      const C =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!C && !ctx) return
      this.sound = create(ctx ?? new C!(), {
        sites: this.s.growth.sites,
        water: this.w.net.map.water?.[0],
        ground: new Ground(this.w.net.map),
        places: this.places(),
        only: true,
        files: this.files,
        sink: { from: STAND + 0.25, seconds: 2.5 },
        cues: [
          ...[3, 2, 1].map(k => [TITLE_TO - k, 'tick'] as const),
          [TITLE_TO, 'zero'],
          [OFF, 'liftoff'],
          [BACK_HOME - BURN / 1.3, 'burn'],
        ],
        flight: { count: COUNT, back: BACK, caught: CATCH },
        begin: id => {
          for (const f of this.s.flocks) if (f.building === id) f.poke(this.w.time)
          this.own.begin(id)
        },
      })
      if (this.r.play === 'intro') this.sound.opening(this.r.clock)
    }
    this.sound.on()
  }
  /** From above: which company is in the middle, and does it fill a good part of the picture? The one that is heard keeps its place until another one has been clearly nearer for a moment. */
  private look(): void {
    const r = this.r,
      t = this.w.time
    if (!r.flat || r.play !== 'tour') {
      this.middle = null
      this.share = 0
      return
    }
    let fx = r.lx - r.ex,
      fy = r.ly - r.ey,
      fz = r.lz - r.ez
    const l = Math.hypot(fx, fy, fz),
      q = Math.hypot(fx, fy)
    fx /= l
    fy /= l
    fz /= l
    const rx = (fy * l) / q,
      ry = (-fx * l) / q,
      ux = ry * fz,
      uy = -rx * fz,
      uz = rx * fy - ry * fx,
      half = Math.min(r.tall, r.tall * r.aspect) / 2
    let best = 9,
      name = '',
      kept = 9,
      big = 0,
      bigger = 0
    for (const c of this.all) {
      const dx = c.x - r.lx,
        dy = c.y - r.ly,
        dz = c.z - r.lz,
        d = Math.hypot(dx * rx + dy * ry, dx * ux + dy * uy + dz * uz) / half,
        k = Math.min(1, Math.max(0, (c.size / half / 2 - 0.2) / 0.13))
      if (k <= 0) continue
      if (c.id === this.middle) {
        kept = d
        big = k
      }
      if (d < best) {
        best = d
        name = c.id
        bigger = k
      }
    }
    if (this.middle && (kept > 1 || big <= 0)) {
      this.middle = null
      kept = 9
    }
    if (best < 0.8 && name !== this.middle && best < kept - 0.16) {
      if (this.next !== name) {
        this.next = name
        this.since = t
      }
      if (!this.middle || t - this.since > 0.15) {
        this.middle = name
        big = bigger
      }
    } else this.next = ''
    this.share = this.middle ? big : 0
  }
  /** what the visitor's own cab does: arriving, turning light, joints of the bridge under both axles */
  private cab(S: Sound): void {
    const r = this.r,
      T = this.w.traffic,
      v = Math.abs(this.w.cab.speed),
      stop = !!r.visit
    if (stop && !this.stop && r.play === 'tour') S.chime()
    this.stop = stop
    if (this.blink !== this.lit) {
      this.lit = this.blink
      if (this.blink) S.cab(this.blink === 1 ? 'blink-on' : 'blink-off', 0.11)
    }
    if (T.Z[0] < 0.25 || v < 0.5) {
      this.joint = -1
      return
    }
    let best = 36,
      n = -1
    for (const d of this.deck)
      for (let i = 0; i < d.x.length; i++) {
        const q = (d.x[i] - T.X[0]) ** 2 + (d.y[i] - T.Y[0]) ** 2
        if (q < best) {
          best = q
          n = Math.floor(d.s[i] / JOINT)
        }
      }
    if (n !== this.joint && n >= 0 && this.joint >= 0) {
      const g = 0.3 + 0.25 * Math.min(1, v / 14)
      S.cab('joint', g)
      S.cab('joint', g * 0.8, Math.min(0.6, 2.6 / v))
    }
    this.joint = n
  }
  /** The places of the sounds come from the map: what is not on it is not heard. */
  private places(): Place[] {
    const M = this.w.net.map,
      o: Place[] = []
    for (const b of M.buildings)
      if (b.state === 'company' || PLACES.some(p => p.id === b.id)) {
        const c = centroid(b.outline),
          x = b.outline.map(p => p[0]),
          y = b.outline.map(p => p[1])
        this.all.push({
          id: b.id,
          x: c[0],
          y: c[1],
          z: b.height * 0.4,
          size: Math.min(58, Math.max(15, Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y), b.height)),
        })
      }
    for (const p of PLACES) {
      const b = M.buildings.find(b => b.id === p.id),
        v = this.s.chimneys.vents.find(v => v.building === p.id),
        k = this.s.tanks.find(k => k.building === p.id)
      let at: readonly number[] | null = b ? centroid(b.outline) : null
      if (k) at = [k.x, k.y]
      if (p.id === 'charger') {
        const c = M.chargers?.[0]
        at = c?.bays.length
          ? [
              c.bays.reduce((n, q) => n + q.at[0], 0) / c.bays.length,
              c.bays.reduce((n, q) => n + q.at[1], 0) / c.bays.length,
            ]
          : null
      }
      if (at) o.push({ ...p, x: at[0], y: at[1], ...(p.every && v ? { every: v.every, phase: v.phase } : {}) })
    }
    return o
  }
  private at(event: string, building: string): void {
    const b = this.w.net.map.buildings.find(b => b.id === building)
    if (b) {
      const c = centroid(b.outline)
      this.sound?.play(event, c[0], c[1])
    }
  }
  /** the company in front of the camera at a stop: when it stands, or on the way along a row when it is almost abreast (there t counts metres) */
  private shown(): string | null {
    const v = this.r.visit
    if (this.r.flying) return ''
    if (!v) return null
    if (this.r.showing !== 'visit') return ''
    const s = v.def.show
    let id = ''
    for (let i = 0; i < s.length; i++) if (v.t >= s[i].t - (v.kind === 'along' ? 8 : 0)) id = s[i].id
    return id
  }
  private none: string[] = []
  private lists = new Map<number, string[]>()
  /** the companies of the next stop */
  private soon(): string[] {
    const n = this.w.cab.nextVisit,
      d = this.w.net.map.visits?.[n]
    if (!d) return this.none
    let l = this.lists.get(n)
    if (!l) this.lists.set(n, (l = d.show.map(s => s.id)))
    return l
  }
  step(): void {
    const S = this.sound,
      a = performance.now(),
      w = this.w,
      r = this.r,
      s = this.s,
      C = w.cab,
      hear = !!S?.wanted && r.play !== 'intro'
    // what has happened since the last picture; counted also while the sound is off, so that nothing old is played later
    s.launches.forEach((l, i) => {
      if (i) return
      if (l.launches !== this.runs) {
        if (l.running && hear) {
          if (l.short) {
            for (let k = 0; k < 3; k++) S!.afar('tick', l.x, l.y, k, r.flat)
            S!.afar('zero', l.x, l.y, 3, r.flat)
            S!.afar('steam', l.x, l.y, 0, r.flat)
            S!.afar('liftoff', l.x, l.y, 2.25, r.flat)
          } else S!.play('launch', l.x, l.y, l.t)
        }
        this.runs = l.launches
      } else if (l.short && hear && l.t >= CATCH - BURN && this.run < CATCH - BURN && this.run > 0)
        S!.afar('burn', l.x, l.y, 0, r.flat)
      else if (!l.running && this.run >= 0 && this.run < SHOW - 1) S?.play('launch-stop')
      this.run = l.t
    })
    s.flocks.forEach((f, i) => {
      if (f.made !== this.flown[i]) {
        this.flown[i] = f.made
        if (hear) this.at('birds', f.building)
      }
    })
    this.own.step(hear ? S : null, this.close)
    for (const v of s.chimneys.vents)
      if (v.building === 'uber' && v.poke !== this.poke) {
        this.poke = v.poke
        if (hear) S!.play('puff', v.x, v.y)
      }
    if (C.door > 0 && this.door === 0 && S?.wanted) S.play('door-open', C.x, C.y)
    if (C.door < this.door) {
      if (!this.down && C.door <= 0.58 /* the recording reaches its thud after .64 s: just then it is shut */) {
        this.down = true
        if (S?.wanted) S.play('door-close', C.x, C.y)
      }
    } else if (C.door > this.door) this.down = false
    this.door = C.door
    if (!S) return
    const T = this.w.traffic
    if (T.hootAt !== this.hooted) {
      this.hooted = T.hootAt
      if (T.cabFree && T.hoot > 0 && T.time - T.hootAt < 0.3)
        S.hoot(1 - Math.hypot(T.X[T.hoot] - T.X[0], T.Y[T.hoot] - T.Y[0]) / 70)
    }
    /* somebody comes towards the visitor on his own side */ const o =
      r.play === 'intro'
        ? r.clock
        : r.clock >= LAND
          ? -2 /* it ran to its end, also where the last picture came late */
          : -1
    S.opening(o)
    if (r.flat) S.setListener(r.lx, r.ly, r.tall * 0.4, (3 * Math.PI) / 4, false)
    else S.setListener(r.ex, r.ey, r.ez, wrap(Math.atan2(r.ly - r.ey, r.lx - r.ex)), r.showing === 'seat' && !r.flying)
    this.look()
    const above = r.flat && r.play === 'tour'
    S.above(above, this.middle, this.share)
    if (above) S.visit(this.middle ?? '', this.none)
    else S.visit(this.shown(), this.soon())
    if (r.play !== 'intro') this.cab(S)
    S.update(w.time, C.speed)
    this.cost = performance.now() - a
  }
}
