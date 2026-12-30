import type { BuildingDef } from './sim/mapformat.ts'
import type { World } from './sim/world.ts'
import type { Rig } from './cam/rig.ts'
import type { Stats } from './stats.ts'
type To = Pick<Stats, 'event' | 'begin' | 'flush'>
/** What is worth noting down of a visit (stats.ts sends it, or not). Looks at the city, changes nothing. */
export class Tell {
  private play: string
  private skip = false
  private clock = 0
  private at: object | null = null
  private rounds: number
  private here = 0
  private since = performance.now()
  private quiet = 0
  private open = false
  private n = 0
  private sum = 0
  private late = 0
  private worst = 0
  private world: World
  private rig: Rig
  private screen: { rounds: number }
  private to: To
  constructor(world: World, rig: Rig, screen: { rounds: number }, to: To) {
    this.world = world
    this.rig = rig
    this.screen = screen
    this.to = to
    this.rounds = screen.rounds
    this.play = rig.play
  }
  loaded(seconds: number, device: string, step: number, zone: string, from: string): void {
    this.to.event('loaded', { seconds: +seconds.toFixed(1), device, step, zone, from })
  }
  skipped(): void {
    this.skip = true
  }
  rocket(how: string): void {
    this.to.event('rocket', { how })
  }
  tap(b: BuildingDef): void {
    if (b.state === 'free') this.to.event('free plot', { plot: b.id })
    else this.to.event('company', { name: b.name, how: 'tap' })
    if (b.launch) this.rocket('tap')
  }
  /** once a picture */
  step(dt: number): void {
    const R = this.rig,
      p = R.play
    if (this.play === 'intro' && p !== 'intro') {
      this.to.event('opening', { way: this.skip ? 'skipped' : 'seen', seconds: +this.clock.toFixed(1) })
      this.skip = false
    }
    if (p === 'intro') this.clock = R.clock
    this.play = p
    if (p !== 'tour') return
    if (!this.open && (this.quiet += dt) > 5) {
      this.open = true
      this.to.begin()
    }
    const v = R.visit
    if (v !== this.at) {
      this.at = v
      if (v && this.world.cab.mode === 0)
        this.to.event('company', {
          name: this.world.net.map.buildings.find(b => b.id === v.def.at)?.name ?? v.def.at,
          how: 'ride',
        })
    }
    if (this.screen.rounds > this.rounds) {
      this.rounds = this.screen.rounds
      this.to.event('ride finished', { round: this.rounds })
    }
  }
  /** How even it runs, told once in a visit: the first 1500 pictures of the ride. gap in ms */
  beat(gap: number): void {
    if (this.n < 0 || this.play !== 'tour' || gap <= 0 || gap > 1000) return
    this.n++
    this.sum += gap
    if (gap > 25) this.late++
    if (gap > this.worst) this.worst = gap
    if (this.n < 1500) return
    this.to.event('smoothness', {
      rate: Math.round((1000 * this.n) / this.sum),
      late: +((100 * this.late) / this.n).toFixed(1),
      longest: Math.round(this.worst),
    })
    this.n = -1
  }
  /** The page goes into the background, or comes back. The time counts only while somebody looks. */
  away(hidden: boolean): void {
    const now = performance.now()
    if (!hidden) {
      this.since = now
      return
    }
    this.here += now - this.since
    this.since = now
    this.to.event('time', { seconds: Math.round(this.here / 1000) })
    this.to.flush(true)
  }
}
