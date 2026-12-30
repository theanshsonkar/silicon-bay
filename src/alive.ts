import type { Kept, Place } from './again.ts'
/** When a phone has too little memory it throws the whole page away without a word, and mostly loads it again by itself. No event tells of it. So the page leaves a small sign while somebody looks at it, and takes it away when it is closed, left or put in the background. A sign that is still there at the next start means: the page died in front of the visitor. Then it comes back lighter (again.ts), not the same way once more. */
const KEY = 'silicon-bay-alive',
  /** older than this: another day, another state of the phone */ OLD = 600_000
export interface Sign {
  /** milliseconds */ t: number
  place: Place | null
  step: number
  lost: number[]
}
/** The sign the last page left behind, if it died a short while ago. */
export function read(text: string | null, now: number): Sign | null {
  try {
    const s = JSON.parse(text ?? 'null') as Sign | null
    return s &&
      Number.isFinite(s.t) &&
      now >= s.t &&
      now - s.t < OLD &&
      Number.isInteger(s.step) &&
      s.step >= 0 &&
      Array.isArray(s.lost) &&
      s.lost.every(Number.isFinite) &&
      (s.place === null || (typeof s.place === 'object' && [s.place.x, s.place.y, s.place.h].every(Number.isFinite)))
      ? s
      : null
  } catch {
    return null
  }
}
/** A new window or a newly opened link, and not the same tab loading itself again: some apps close their built-in browser without telling the page, so one such sign proves nothing. It is only counted; the second one within three minutes makes the page lighter. */
export const doubted = (s: Sign, same: boolean, now: number, within: number): boolean =>
  !same && !s.lost.some(t => now - t < within)
export const keptOf = (s: Sign): Kept => ({ place: s.place, step: s.step, lost: s.lost })
/** true: this tab has shown the page before */
export function sameTab(): boolean {
  try {
    const o = sessionStorage.getItem(KEY + '-tab') === '1'
    sessionStorage.setItem(KEY + '-tab', '1')
    return o
  } catch {
    return false
  }
}
export class Alive {
  private at = 0
  private off = false
  /** wide: a phone, which shows one page at a time: the sign is found even when the visitor opens the link anew. Elsewhere it belongs to the tab, so that a second window is not taken for a death. */
  private readonly wide: boolean
  constructor(wide: boolean) {
    this.wide = wide
  }
  private store(): Storage {
    return this.wide ? localStorage : sessionStorage
  }
  /** once, at the start */ found(now: number): Sign | null {
    try {
      const t = this.store().getItem(KEY)
      this.store().removeItem(KEY)
      return read(t, now)
    } catch {
      return null
    }
  }
  /** about every two seconds, and once before the heavy loading begins */
  beat(now: number, sign: () => Omit<Sign, 't'>, at_once = false): void {
    if (this.off || (!at_once && now - this.at < 2000)) return
    this.at = now
    try {
      this.store().setItem(KEY, JSON.stringify({ t: now, ...sign() }))
    } catch {
      /* then a death stays unnoticed */
    }
  }
  /** closed, left, in the background, or the page itself has noticed the loss */ gone(for_good = false): void {
    if (for_good) this.off = true
    this.at = 0
    try {
      this.store().removeItem(KEY)
    } catch {
      /* nothing stands there */
    }
  }
}
