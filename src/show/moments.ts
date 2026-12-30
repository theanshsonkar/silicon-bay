/** MOMENTS FOR THE SOUND. This file is the one place where they are fired; the sound listens with `moments.on = (name, x, y, late) => ...`.
 *  x, y = place in the city in metres; late = seconds since the moment itself (nearly always 0; more if the page was hidden).
 *  Every moment is fired once each time it happens, also while the sound is off, so that nothing old is played later. No moment comes while a visitor jumps over it with "Skip".
 *
 *  OPENING (seconds after the opening began; "Watch again" begins it anew)
 *    bridge-towers    2.6    the two towers rise out of the water
 *    bridge-cables    3.2    the cables run from tower to tower
 *    letters-rise     3.7    SILICON BAY begins to stand up, letter after letter until 7.6
 *    bridge-deck      3.5    the road grows from both banks towards the middle
 *    bridge-closed    5.3    the road meets in the middle; only now the far bank begins to grow
 *    letters-sink    10.65   the letters sink into the ground, 2.5 seconds, while the camera dives
 *  STOPS (whenever the cab gets there; the lengths stand in city/visits.json)
 *    camera-out       the camera leaves the cab, the flight takes about 1.2 seconds
 *    camera-back      it is in the seat again (or behind the cab)
 *  ROCKET (seconds after the countdown began, see SECONDS in show/launch.ts; also for the launches without a camera)
 *    countdown        0      the board says READY, from 2.3 on "T-00:03"; the arms open; at the first stop the camera glides to the water meanwhile
 *    ignition         4.6    the engines light; the rocket leaves the table at 5.3
 *    gone             9.8    it has left the picture; quiet for 1.1 seconds
 *    return          10.9    the lower part comes back from above, engines burning
 *    catch           16.1    the arms have it; people cheer for 1.8 seconds
 */
import type { World } from '../sim/world.ts'
import type { Rig } from '../cam/rig.ts'
import type { Show } from './show.ts'
import { STAND, TITLE_FROM } from './growth.ts'
import { BACK, CATCH, COUNT, GONE } from './launch.ts'
export type Moment =
  | 'bridge-towers'
  | 'bridge-cables'
  | 'letters-rise'
  | 'bridge-deck'
  | 'bridge-closed'
  | 'letters-sink'
  | 'camera-out'
  | 'camera-back'
  | 'countdown'
  | 'ignition'
  | 'gone'
  | 'return'
  | 'catch'
interface Mark {
  name: Moment
  t: number
  x: number
  y: number
}
const ROCKET: [Moment, number][] = [
  ['countdown', 0],
  ['ignition', COUNT - 0.7],
  ['gone', GONE],
  ['return', BACK],
  ['catch', CATCH],
]
export class Moments {
  on: ((name: Moment, x: number, y: number, late: number) => void) | null = null
  readonly opening: Mark[] = []
  private clock = -1
  private runs: number[]
  private at: number[]
  private out = false
  private w: World
  private s: Show
  private r: Rig
  constructor(w: World, s: Show, r: Rig) {
    this.w = w
    this.s = s
    this.r = r
    this.runs = s.launches.map(l => l.launches)
    this.at = s.launches.map(() => -1)
    const B = w.net.map.things?.find(t => t.growth),
      T = w.net.map.buildings.find(b => b.kind === 'title'),
      c = T
        ? T.outline.reduce((n, p) => [n[0] + p[0] / T.outline.length, n[1] + p[1] / T.outline.length], [0, 0])
        : [0, 0]
    if (B) {
      const { start: a, seconds: d } = B.growth!
      for (const [name, u] of [
        ['bridge-towers', 0.04],
        ['bridge-cables', 0.2],
        ['bridge-deck', 0.29],
        ['bridge-closed', 0.83],
      ] as const)
        this.opening.push({ name, t: a + d * u, x: B.at[0], y: B.at[1] })
    }
    if (T)
      this.opening.push(
        { name: 'letters-rise', t: TITLE_FROM, x: c[0], y: c[1] },
        { name: 'letters-sink', t: STAND + 0.25, x: c[0], y: c[1] },
      )
    this.opening.sort((a, b) => a.t - b.t)
  }
  step(): void {
    const r = this.r,
      t = r.play === 'intro' ? r.clock : -1
    if (t >= 0) {
      const from = t < this.clock ? -1 : this.clock
      for (const m of this.opening) if (m.t > from && m.t <= t && t - m.t < 1) this.on?.(m.name, m.x, m.y, t - m.t)
    }
    this.clock = t
    this.s.launches.forEach((l, i) => {
      if (l.launches !== this.runs[i]) {
        this.runs[i] = l.launches
        this.at[i] = -1
      }
      if (!l.running) {
        this.at[i] = -1
        return
      }
      for (const [name, m] of ROCKET) if (m > this.at[i] && m <= l.t && l.t - m < 1) this.on?.(name, l.x, l.y, l.t - m)
      this.at[i] = l.t
    })
    const out = r.play === 'tour' && (r.visit !== null || (this.out && r.flying))
    if (out !== this.out) {
      this.out = out
      if (r.play === 'tour') this.on?.(out ? 'camera-out' : 'camera-back', this.w.cab.x, this.w.cab.y, 0)
    }
  }
}
