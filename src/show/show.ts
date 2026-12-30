import { AWAY, OPEN, SHUT } from '../cam/board.ts'
import type { World } from '../sim/world.ts'
import type { ReelShot } from '../sim/mapformat.ts'
import type { Rig } from '../cam/rig.ts'
import { Chimneys } from './chimneys.ts'
import { Growth, LAND } from './growth.ts'
import { BACK, COUNT, Launch, QUICK_END } from './launch.ts'
import { Campus } from './campus.ts'
import { Dino } from './dino.ts'
import { Stories } from './stories.ts'
import { SignCrane } from './crane.ts'
import { Tank } from './tank.ts'
import { Flock } from './flock.ts'
/** Everything that happens besides driving and walking: chimneys, rocket, birds, commits. All of it comes from the entries of the buildings. No picture here. */
/** metres before the stop with the long launch from which on no new flight begins: the running one ends well before the cab is there */ const PADFREE = 300
export class Show {
  readonly world: World
  readonly growth: Growth
  readonly chimneys: Chimneys
  readonly launches: Launch[]
  readonly flocks: Flock[]
  readonly dinos: Dino[]
  readonly campuses: Campus[]
  readonly tanks: Tank[]
  readonly cranes: SignCrane[]
  readonly stories: Stories
  readonly commits: { building: string; at: number }[] = []
  private fired = -1
  private waits = false
  /** the picture is the one from above */ private above = false
  private look = 0
  private watched = false
  private last = -1
  constructor(w: World) {
    const B = w.net.map.buildings
    this.world = w
    this.growth = new Growth(B, 3.8, w.net.map)
    this.chimneys = new Chimneys(B)
    this.launches = B.filter(b => b.launch && b.state !== 'free').map(b => new Launch(b))
    this.dinos = B.filter(b => b.dino && b.state !== 'free').map(b => new Dino(b))
    this.campuses = B.filter(b => b.campus && b.state !== 'free').map(b => new Campus(b))
    this.stories = new Stories(w.net)
    this.cranes = B.filter(b => b.crane && b.state !== 'free').map(b => new SignCrane(b))
    this.tanks = B.filter(b => b.tank && b.state !== 'free').map(b => new Tank(b, this.chimneys))
    this.flocks = B.filter(b => b.flock && b.state !== 'free').map(b => new Flock(b, w.net.map))
  }
  /** Something happens on a building because of a click or a film shot. false = nothing lives there */
  happen(name: string, building = ''): boolean {
    const t = this.world.now,
      L = this.launches.find(l => !building || l.building === building),
      F = this.flocks.find(f => !building || f.building === building)
    if (name === 'launch') return this.launch(L, this.above, true)
    if (name === 'catch') {
      if (!L) return false
      if (!L.running) L.start(t)
      L.t = BACK - 0.4
      return true
    }
    if (name === 'birds') return !!F?.poke(t)
    if (name === 'bubbles') return this.chimneys.poke(building, t)
    if (name === 'commit') {
      this.commits.push({ building, at: t })
      return true
    }
    return false
  }
  /** The cab stands where a film shot wants it. */
  private put(c: NonNullable<ReelShot['cab']>): void {
    const w = this.world,
      N = w.net
    if ('at' in c) {
      w.cab.place(c.at[0], c.at[1], c.dir === undefined ? null : (c.dir * Math.PI) / 180, c.wait)
      return
    }
    if ('building' in c) {
      const S = N.stops.find(s => s.building === c.building)
      if (!S) return
      const L = N.lines[S.lane],
        k = Math.max(0, Math.round((S.s - c.before) / L.step))
      w.cab.place(L.x[k], L.y[k], way(L, k), 0, 6)
      return
    }
    const r = N.roads.find(r => r.def.id === c.road)
    if (!r) return
    const l = r.line,
      k = Math.min(l.x.length - 1, Math.round(c.s / l.step))
    w.cab.place(l.x[k], l.y[k], way(l, k), 0, 8)
  }
  /** The rocket for the camera at the stop: seconds since the countdown began, -1 = nothing goes on. start: begin now with the full count, unless one is just on its way up; one that is coming down makes room */
  forVisit(start: boolean, anew = false): number {
    const l = this.launches[0]
    if (!l) return -1
    if (start) {
      if (l.running && (anew || l.t < COUNT || l.t > BACK)) l.cut()
      if (!l.running) this.launch(l, false)
    }
    return l.t
  }
  private launch(l: Launch | undefined, short: boolean, soon = short): boolean {
    if (!l?.start(this.world.now, short, soon)) return false
    for (const f of this.flocks) f.scare(this.world.now)
    return true
  }
  /** when somebody clicked on a house last */ readonly touched = new Map<string, number>()
  click(building: string): void {
    this.touched.set(building, this.world.time)
    const b = this.world.net.map.buildings.find(b => b.id === building)
    if (!b) return
    if (b.launch) this.happen('launch', building)
    if (b.flock) this.happen('birds', building)
    if (b.chimney) this.happen('bubbles', building)
    this.campuses.find(c => c.building === building)?.poke(this.world.now)
    this.dinos.find(d => d.building === building)?.poke(this.world.now)
    this.world.eggs.find(e => e.building === building)?.poke(this.world.now)
    if (b.front) this.happen('commit', building)
  }
  private clear = false
  private walk: [number, number] = [-1, 0]
  private shown = ''
  /** second of the opening, also a little beyond its end: the rocket is still being put down */ private after = -1
  /** After the camera of every picture: the rocket of the opening keeps to the clock of the opening. */
  picture(rig: Rig): void {
    if (rig.play === 'intro') {
      this.after = rig.clock
      if (!rig.calm) for (const l of this.launches) l.quick(rig.clock)
    } else if (this.after >= 0) {
      if (this.after < LAND - 0.2 && rig.clock < LAND) this.after = -1 /* Skip: all stands ready at once */
      if (this.after > QUICK_END || rig.calm) this.after = -1
      for (const l of this.launches) l.quick(this.after)
    }
  }
  step(dt: number, rig: Rig): void {
    const w = this.world,
      t = w.now
    this.above = rig.flat
    if (rig.play !== 'intro' && this.after >= 0) {
      this.after += dt
      this.picture(rig)
    }
    if (rig.play !== 'intro') {
      for (const f of this.flocks) f.step(t)
      if (this.after < 0) {
        const C = w.cab,
          D = w.net.map.visits,
          stop =
            !!rig.visit?.def.launch ||
            (!rig.flat && C.nextVisit >= 0 && !!D?.[C.nextVisit].launch && C.nextIn < PADFREE)
        for (const l of this.launches) {
          const was = l.launches
          if (
            (this.look -= dt) <= 0 ||
            (this.watched && !l.busy) /* it may start now: only if it is really in the picture */
          ) {
            this.look = 0.3
            this.watched = rig.has(l.x, l.y, 45)
          }
          l.step(dt, t, this.watched, rig.play === 'tour' && !stop)
          if (l.launches !== was && !l.short) for (const f of this.flocks) f.scare(t)
        }
      }
    }
    // the camera comes to a building with birds: they fly out, with or without sound
    {
      const v = rig.visit,
        q = v?.def.show
      let id = ''
      if (v && q) for (const s of q) if (v.t >= s.t + 0.4) id = s.id
      if (id !== this.shown) {
        this.shown = id
        if (id) for (const f of this.flocks) if (f.building === id) f.poke(t)
      }
    }
    for (const c of this.campuses) c.step(dt, t, w.cab.x, w.cab.y)
    // in the opening the cab stands in its bay from the first moment on, opens its door as the camera comes, and leaves when the visitor sits
    if (this.clear !== (rig.play === 'intro' && rig.clock > 5)) {
      this.clear = !this.clear
      const C = w.cab,
        P = w.people
      if (this.clear) this.walk = P.nearest(C.x + Math.sin(C.h) * 3.5, C.y - Math.cos(C.h) * 3.5)
      const [n, s] = this.walk
      if (n >= 0)
        P.shut(
          n,
          Math.max(0, s - 10),
          s + 8,
          this.clear,
          true,
        ) /* nobody walks into the picture beside the cab while the camera goes round it */
    }
    const at = w.net.map.start
    if (rig.play !== 'intro') {
      if (this.waits) {
        this.waits = false
        if (rig.clock < LAND) w.cab.soon(1.1)
      }
    } else if (!this.waits && at) {
      this.waits = true
      w.cab.park(AWAY - rig.clock, AWAY - OPEN, AWAY - SHUT)
    } else if (this.waits)
      w.cab.until(AWAY - rig.clock) /* always by the clock of the opening, also where it waits or jumps */
    // events of the film
    if (rig.play === 'reel') {
      const s = rig.reel[rig.reelIndex]
      if (rig.reelIndex !== this.last) {
        this.last = rig.reelIndex
        this.fired = -1
        if (s?.cab) this.put(s.cab)
      }
      s?.events?.forEach((e, i) => {
        if (i > this.fired && rig.reelAt >= e.at) {
          this.fired = i
          this.happen(e.name, e.building)
        }
      })
    } else this.last = -1
  }
}
const way = (l: { x: ArrayLike<number>; y: ArrayLike<number> }, k: number): number => {
  const b = Math.min(l.x.length - 1, k + 1)
  return Math.atan2(l.y[b] - l.y[b - 1], l.x[b] - l.x[b - 1])
}
