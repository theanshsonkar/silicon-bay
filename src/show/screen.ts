import type { World } from '../sim/world.ts'
import { DRIVE, TOUR } from '../sim/cab.ts'
import { centroid, clamp, polyDist, wrap } from '../sim/geom.ts'
import cab from '../../city/cab.json' with { type: 'json' }
import project from '../../city/name.json' with { type: 'json' }
import type { Show } from './show.ts'
/** What the screen in the cab says. Only to look at. Four moments take the whole screen for a few seconds. */
export type Page = 'map' | 'hello' | 'rocket' | 'bridge' | 'end'
export const TEXT = { left: 'Look left!', right: 'Look right!', ahead: 'Look ahead!', behind: 'Look behind you!' }
const HOLD: Record<Page, number> = { map: 0, hello: 5, rocket: 6, bridge: 5, end: 7 },
  RANK: Record<Page, number> = { map: 0, hello: 1, bridge: 2, end: 3, rocket: 4 }
export class Screen {
  /** the button for the look from outside is there: a few seconds after the ride has begun, and then for good */ offer = false
  private satAt = -1
  /** seconds in the seat until then */ static readonly WAIT = 7
  page: Page = 'map'
  /** first and second line of the moment */ word = ''
  small = ''
  /** company at hand, '' = none */ passing = ''
  line = ''
  /** next company and seconds until then, -1 = not shown */ next = ''
  eta = -1
  private until = 0
  private w: World
  private s: Show
  private at: { i: number; x: number; y: number; r: number }[] = []
  private near = -1
  /** seconds since the company at hand went out of sight, and the one whose name has gone for that */ private away = 0
  private past = -1
  private stop = -1
  private stopTill = -1
  private look = 0
  private since = -9
  private want = -1
  private looks = 0
  private high = false
  private flying = false
  rounds = 0
  /** the greeting comes once, not at every change of view */ private greeted = false
  constructor(w: World, s: Show) {
    this.w = w
    this.s = s
    w.net.map.buildings.forEach((b, i) => {
      if ((b.kind !== 'company' && b.kind !== 'garage') || b.state === 'free' || !b.name) return
      const c = centroid(b.outline)
      this.at.push({ i, x: c[0], y: c[1], r: Math.max(...b.outline.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]))) })
    })
    this.rounds = this.gone()
  }
  private gone(): number {
    const C = this.w.cab
    let least = 1e9
    for (const i of C.order) least = Math.min(least, C.passed[i])
    return least === 1e9 ? 0 : least
  }
  private say(p: Page, word: string, small = ''): void {
    if (this.page !== 'map' && RANK[p] < RANK[this.page]) return
    this.page = p
    this.word = word
    this.small = small
    this.until = this.w.time + HOLD[p]
  }
  /** one of several sentences, another one each time */
  private pick(p: Page, from: { big: string; small: string }[], n: number): void {
    const q = from[n % from.length]
    this.say(p, q.big.replace('{name}', project.name), q.small.replace('{name}', project.name))
  }
  private climbs = 0
  private starts = 0
  /** seat: the visitor sits in the cab */
  step(seat: boolean): void {
    const w = this.w,
      C = w.cab,
      t = w.now,
      M = w.net.map
    if (seat && !this.greeted) {
      this.greeted = true
      this.page = 'map'
      this.pick('hello', cab.gettingIn, 0)
    }
    if (t >= this.until) this.page = 'map'
    if (seat && !this.offer) {
      if (this.satAt < 0 || t < this.satAt) this.satAt = t
      if (t - this.satAt > Screen.WAIT && this.page === 'map') this.offer = true
    }
    const L = this.s.launches.find(l => l.running)
    if (L && !this.flying) {
      const a = (wrap(Math.atan2(L.y - C.y, L.x - C.x) - C.h) * 180) / Math.PI
      this.say(
        'rocket',
        Math.abs(a) < 22 ? TEXT.ahead : Math.abs(a) > 150 ? TEXT.behind : a > 0 ? TEXT.left : TEXT.right,
        cab.launch[this.starts++ % cab.launch.length].small,
      )
    }
    this.flying = !!L
    const up = w.traffic.Z[0] > 3
    if (up && !this.high) this.pick('bridge', cab.bridge, this.climbs++)
    this.high = up
    if (t < this.look) return
    this.look = t + 0.25
    const g = this.gone()
    if (g > this.rounds) this.pick('end', cab.end, g - 1)
    this.rounds = g
    const S = C.mode === TOUR && C.order.length ? w.net.stops[C.order[C.goal]] : null,
      d = S ? w.traffic.distanceTo(0, S.lane, S.s) : -1
    if (S && d >= 0 && d < 22) {
      this.stop = M.buildings.findIndex(q => q.id === S.building)
      this.stopTill = t + 1
    }
    let b = -1,
      most = 0,
      mine = 0
    for (const q of this.at) {
      /* what one sees: the one that stands largest before the windscreen, not the one whose wall is nearest */ const dx =
          q.x - C.x,
        dy = q.y - C.y,
        m = Math.hypot(dx, dy)
      if (m > q.r + 60 || q.i === this.past) continue
      const e = Math.max(3, polyDist(M.buildings[q.i].outline, C.x, C.y))
      if (e > (M.buildings[q.i].kind === 'garage' ? 25 : 45)) continue
      const a = Math.abs(wrap(Math.atan2(dy, dx) - C.h)),
        front = clamp((1.25 - a) / 0.35 + (q.r / m) * 0.5, 0, 1),
        size =
          front *
          Math.atan(M.buildings[q.i].height / e) *
          Math.atan(q.r / Math.max(e, m - q.r * 0.5)) *
          (q.i === this.near ? 1.35 : 1) *
          (M.buildings[q.i].kind === 'garage' ? 0.4 : 1)
      if (q.i === this.near) mine = size
      if (size > most) {
        most = size
        b = q.i
      }
    }
    if (t < this.stopTill && !this.steering) b = this.stop
    else if (b !== this.near && this.near >= 0) {
      /* a name stays at least three seconds, unless it is already behind the cab or something much larger comes, and beside the cab until something else stands in front */ const o =
          this.at.find(q => q.i === this.near)!,
        a = Math.abs(wrap(Math.atan2(o.y - C.y, o.x - C.x) - C.h))
      if (
        (t - this.since < 3 && (b < 0 || (a < 1.9 && most < mine * 2.2))) ||
        (b < 0 && a < 2 && polyDist(M.buildings[o.i].outline, C.x, C.y) < 30)
      )
        b = this.near
    }
    if (b !== this.want) {
      this.want = b
      this.looks = 0
    }
    const o = this.at.find(q => q.i === this.near),
      gone = !o || Math.abs(wrap(Math.atan2(o.y - C.y, o.x - C.x) - C.h)) > 1.9
    if (b !== this.near && ++this.looks < 4 && t >= this.stopTill && !(gone && b >= 0))
      b = this.near /* and no name for half a second */
    {
      /* three seconds after it has gone out of sight the name goes too, and comes back only when the company stands before the cab again */ const out =
        (i: number, from = 1): boolean => {
          const q = this.at.find(q => q.i === i)
          if (!q) return false
          const dx = q.x - C.x,
            dy = q.y - C.y,
            m = Math.hypot(dx, dy)
          return Math.abs(wrap(Math.atan2(dy, dx) - C.h)) - 0.5 * Math.asin(Math.min(1, q.r / m)) > from
        }
      if (this.past >= 0 && !out(this.past, 0.8)) this.past = -1
      if (
        b < 0 ||
        b !== this.near ||
        !out(b) ||
        (S && M.buildings[b].id === S.building) /* it is only being driven to */
      )
        this.away = 0
      else if (C.speed > 0.5 && (this.away += 0.25) > 3) {
        this.past = b
        this.away = 0
        this.stopTill = 0
        b = -1
      }
    }
    if (b !== this.near) this.since = t
    this.near = b
    const B = b >= 0 ? M.buildings[b] : null
    this.passing = B?.name ?? ''
    this.line = B?.card?.checked ? (B.card.short ?? B.card.line ?? '') : '' // only sentences somebody has checked
    if (!S) {
      this.next = ''
      this.eta = -1
      return
    }
    let N = S,
      e = d
    if (B && B.id === S.building) {
      N = w.net.stops[C.order[(C.goal + 1) % C.order.length]]
      e = w.traffic.distanceTo(0, N.lane, N.s)
    } // what one passes is not what comes next
    this.next = M.buildings.find(q => q.id === N.building)?.name ?? ''
    this.eta = e < 0 ? -1 : e / 6.5
  }
  get steering(): boolean {
    return this.w.cab.mode === DRIVE
  }
}
