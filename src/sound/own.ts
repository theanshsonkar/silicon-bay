import type { World } from '../sim/world.ts'
import type { Show } from '../show/show.ts'
import { centroid, wrap } from '../sim/geom.ts'
import type { Sound } from './sound.ts'
/** The small sounds of the companies whose parts move by the clock of the page or by a click (view/more.ts): the picture and the sound follow the same moments. */
/** seconds after a click or after the camera has come: what is heard. The same moments as in view/more.ts */
export const TRICKS: Record<string, readonly (readonly [number, string])[]> = {
  duolingo: [
    [0.05, 'head'],
    [0.35, 'hoot'],
    [1.7, 'owlets'],
    [3.6, 'owlets'],
  ],
  snapchat: [
    [0.3, 'pop'],
    [2.55, 'pop'],
  ],
  zoom: [
    [0.05, 'leave'],
    [0.9, 'meow'],
  ],
  pinterest: [
    [0.02, 'wobble'],
    [0.3, 'cards'],
    /* pinned up again */ [3.5, 'cards'],
  ],
  netflix: [
    [0.1, 'slide'],
    [3.1, 'slide'],
  ],
}
/** again and again by the clock: company, sound, how often in seconds, at which second of it. The ball strikes every 6.4 s and is heard at every second strike */
export const BEATS_OF: readonly (readonly [string, string, number, number])[] = [
  ['snapchat', 'pop', 14, 9.35],
  ['snapchat', 'pop', 14, 11.55],
  ['theranos', 'strike', 12.8, 0],
  ['theranos', 'rubble', 12.8, 0.35],
  ['theranos', 'plop', 7, 6.33],
]
/** radians a second from which the turning head of the owl is heard, and seconds until it is heard again */ const FAST = 0.55,
  REST = 7
export class Own {
  private at = new Map<string, readonly number[]>()
  private last = -1
  private way = 0
  private head = -99
  private w: World
  private s: Show
  constructor(w: World, s: Show) {
    this.w = w
    this.s = s
    for (const id of [...Object.keys(TRICKS), 'theranos']) {
      const b = w.net.map.buildings.find(b => b.id === id)
      if (b) this.at.set(id, centroid(b.outline))
    }
  }
  /** The camera has come to this company: it does what it does after a click. */
  begin(id: string): void {
    if (TRICKS[id]) this.s.touched.set(id, this.w.time)
  }
  /** After every picture. S: null while nothing is to be heard; the moments are counted all the same, so that nothing old is played later. */
  step(S: Sound | null, near: (x: number, y: number) => boolean): void {
    const t = this.w.time,
      was = this.last
    this.last = t
    const calm = was < 0 || t < was || t - was > 0.5
    for (const id in TRICKS) {
      const c = this.at.get(id),
        k = this.s.touched.get(id)
      if (!c || k === undefined) continue
      const a = calm ? 1e9 : was - k
      for (const [m, n] of TRICKS[id]) if (a < m && t - k >= m && S && near(c[0], c[1])) S.play(n, c[0], c[1])
    }
    if (!calm && S)
      for (const [id, n, every, m] of BEATS_OF) {
        const c = this.at.get(id)
        if (
          c &&
          Math.floor((t - m) / every) !== Math.floor((was - m) / every) &&
          near(c[0], c[1]) &&
          !(t - (this.s.touched.get(id) ?? -99) < 4)
        )
          S.play(n, c[0], c[1])
      }
    const o = this.at.get('duolingo')
    if (o) {
      const C = this.w.cab,
        a = Math.atan2(C.y - o[1], C.x - o[0]),
        v = calm ? 0 : Math.abs(wrap(a - this.way)) / Math.max(1e-3, t - was)
      this.way = a
      if (S && v > FAST && t - this.head > REST && Math.hypot(C.x - o[0], C.y - o[1]) < 45) {
        this.head = t
        S.play('head', o[0], o[1])
      }
    }
  }
}
