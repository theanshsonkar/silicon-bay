import { DRIVE } from './sim/cab.ts'
import type { World } from './sim/world.ts'
import type { Rig, View } from './cam/rig.ts'
/** The browser can take the graphics memory away at any time (a weak card, a phone in the pocket). Nothing on the card survives that, so the page loads itself again, one quality step lower, and goes on where it was. No three.js here. */
export interface Place {
  play: string
  clock: number
  x: number
  y: number
  h: number
  wheel: boolean
  view: View
  /** number of the stop the camera was showing, or -1 */ stop: number
  bird: { x: number; y: number; tall: number } | null
}
export interface Kept {
  place: Place | null
  step: number
  /** when it happened, in milliseconds */ lost: number[]
}
const KEY = 'silicon-city-back',
  MARK = 'silicon-city-back:'
/** so many times in so short a time: loading again does not help */ export const TIMES = 3,
  WITHIN = 180_000

/** Where the visitor is now. */
export function placeOf(w: World, r: Rig): Place {
  const C = w.cab,
    v = r.visit,
    B = r.bird,
    i = v && v.kind !== 'peek' ? w.net.map.visits!.indexOf(v.def) : -1
  return {
    play: r.play,
    clock: r.clock,
    x: C.x,
    y: C.y,
    h: C.h,
    wheel: C.mode === DRIVE,
    view: r.view,
    stop: i < 0 ? -1 : w.net.stops.findIndex(s => s.visit === i),
    bird: r.view === 'bird' && !B.follow ? { x: B.x, y: B.y, tall: B.wantTall } : null,
  }
}
/** Puts everything back there. A stop begins again: the cab stands a little before it. */
export function goBack(w: World, r: Rig, p: Place): void {
  const C = w.cab,
    S = p.stop >= 0 ? w.net.stops[p.stop] : null
  if (S) {
    const L = w.net.lines[S.lane],
      k = Math.max(0, Math.round((S.s - 22) / L.step))
    C.place(L.x[k], L.y[k], null)
  } else C.place(p.x, p.y, p.h, 0, p.wheel ? 0 : 4)
  if (r.view !== p.view) r.choose(p.view)
  if (p.bird) {
    const B = r.bird
    B.follow = B.goal = false
    B.x = B.ax = p.bird.x
    B.y = B.ay = p.bird.y
    B.tall = B.wantTall = p.bird.tall
    B.vx = B.vy = B.px = B.py = 0
  }
  if (p.wheel) C.take()
}
/** What happens after this loss: which step, and is another try worth it? */
export function after(
  k: Kept | null,
  step: number,
  last: number,
  place: Place | null,
  now: number,
): { kept: Kept; again: boolean } {
  const lost = [...(k?.lost ?? []).filter(t => now - t < WITHIN), now]
  // lost twice in the opening: the visitor gets the ride instead of the same thing a third time
  const p = place && place.play !== 'tour' && lost.length > 1 ? { ...place, play: 'tour', stop: -1 } : place
  return { kept: { place: p, step: Math.min(last, step + 1), lost }, again: lost.length < TIMES || step < last }
}
const good = (q: unknown): Kept | null => {
  const k = q as Kept | null
  return k &&
    typeof k === 'object' &&
    Number.isInteger(k.step) &&
    k.step >= 0 &&
    Array.isArray(k.lost) &&
    k.lost.every(Number.isFinite) &&
    (k.place === null || (typeof k.place === 'object' && [k.place.x, k.place.y, k.place.h].every(Number.isFinite)))
    ? k
    : null
}
/** Kept only for this tab and only until it is closed. Where the browser refuses the store, the name of the window does the same. */
export function keep(k: Kept): void {
  const s = JSON.stringify(k)
  try {
    sessionStorage.setItem(KEY, s)
  } catch {
    try {
      window.name = MARK + s
    } catch {
      /* then it starts from the beginning */
    }
  }
}
export function kept(): Kept | null {
  try {
    const s = sessionStorage.getItem(KEY)
    if (s) return good(JSON.parse(s))
  } catch {
    /* not allowed */
  }
  try {
    if (window.name.startsWith(MARK)) return good(JSON.parse(window.name.slice(MARK.length)))
  } catch {
    /* broken */
  }
  return null
}
