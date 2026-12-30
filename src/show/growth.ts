import type { BuildingDef, MapFile, P2 } from '../sim/mapformat.ts'
import { centroid, clamp } from '../sim/geom.ts'

/** The opening: how the city builds itself, as plain data. For every building and every moment this says how far each part is, so a picture can be made of any time value.
 *  Order of parts: ground, digger, rods, walls, floor after floor at uneven heights, front two floors behind, roof last, then the sign draws itself. */
export const /* the opening keeps to its music (public/sounds/opening.mp3, 120 beats a minute): short breath at 7.5 s, full hit at 8 s = the last letter stands and the camera with it */ TITLE_FROM = 4.3,
  TITLE_TO = 8,
  STAND = 10.4,
  /** until then the way down is still the picture from above, only nearer: the camera has not turned yet */ LEAVE = 10.82,
  /** so many seconds before that its first list of the visible is put together, a little in every picture */ READY = 1,
  /** the rocket is caught, at the last hit but two bars */ DOCK = 16.4,
  /** the visitor sits in the cab */ LAND = 19.6,
  /** the first ones have begun before the picture is there */ EARLY = -0.75,
  /** the first second of the launch site */ PAD = 1.8,
  /** the camera glides evenly until then */ GLIDE = 7.5,
  /** and stands still from here on */ WIDE = 8
/** numbers per building */
export const P = {
  ground: 0,
  digger: 1,
  rods: 2,
  /** finished raw floors, with fraction */ raw: 3,
  /** finished front floors */ front: 4,
  crane: 5,
  roof: 6,
  sign: 7,
  /** height factor of the topmost floor, may be a little over 1 */ kick: 8,
} as const
export const PARTS = 9
export interface Site {
  building: string
  kind: BuildingDef['kind'] | 'thing'
  start: number
  seconds: number
  floors: number
  x: number
  y: number
  r: number
  /** a company with a name, not a free plot */ famous?: boolean
  rocket?: boolean
}
/** too far, then back: the small bounce of the toy city */
export const over = (t: number, s = 1.7): number => {
  const u = clamp(t, 0, 1) - 1
  return 1 + (s + 1) * u * u * u + s * u * u
}
export const soft = (t: number): number => {
  const u = clamp(t, 0, 1)
  return u * u * (3 - 2 * u)
}
/** does the straight way between two places cross this water? */
const across = (w: P2[], ax: number, ay: number, bx: number, by: number): boolean => {
  const side = (px: number, py: number, qx: number, qy: number, x: number, y: number): boolean =>
    (qx - px) * (y - py) - (qy - py) * (x - px) > 0
  for (let i = 0; i < w.length; i++) {
    const p = w[i],
      q = w[(i + 1) % w.length]
    if (
      side(ax, ay, bx, by, p[0], p[1]) !== side(ax, ay, bx, by, q[0], q[1]) &&
      side(p[0], p[1], q[0], q[1], ax, ay) !== side(p[0], p[1], q[0], q[1], bx, by)
    )
      return true
  }
  return false
}
const part = (t: number, a: number, b: number): number => clamp((t - a) / (b - a), 0, 1)

export class Growth {
  readonly sites: Site[] = []
  constructor(all: BuildingDef[], floor = 3.8, map?: Pick<MapFile, 'things' | 'water'>) {
    const big = all.filter(b => b.kind === 'company' || b.kind === 'garage'),
      title = all.filter(b => b.kind === 'title'),
      rest = all.filter(b => b.kind === 'filler' || b.kind === 'house')
    const add = (b: BuildingDef, start: number, seconds: number): void => {
      const c = centroid(b.outline)
      let r = 0
      for (const p of b.outline) r = Math.max(r, Math.hypot(p[0] - c[0], p[1] - c[1]))
      this.sites.push({
        building: b.id,
        kind: b.kind,
        start: b.growth?.start ?? start,
        seconds: b.growth?.seconds ?? seconds,
        floors: Math.max(1, Math.round(b.height / floor)),
        x: c[0],
        y: c[1],
        r,
        ...(b.kind === 'company' && b.state !== 'free' ? { famous: true } : {}),
        ...(b.launch ? { rocket: true } : {}),
      })
    }
    for (const b of big) add(b, 0, clamp(1.3 + b.height * 0.045, 1.5, 3))
    // the title starts late; first row well ahead of the second, letters not from left to right
    {
      const JUMP = [2, 5, 0, 6, 3, 1, 4],
        second = title.length - 7,
        most = Math.max(0, ...JUMP.slice(0, Math.max(0, second)))
      title.forEach((b, i) => {
        const row = i < 7 ? 0 : 1
        if (row)
          add(
            b,
            TITLE_TO - 0.04 - 2.05 - (most - JUMP[(i - 7) % 7]) * 0.11,
            2.05,
          ) /* however many letters: the last one stands at the hit of the music */
        else add(b, TITLE_FROM + JUMP[i] * 0.11, 2.2)
      })
    }
    rest.forEach((b, i) => add(b, 0.1 + ((i * 0.618034) % 1) * 5.6, b.kind === 'house' ? 0.8 : 1.2))
    const T = map?.things ?? []
    for (const t of T)
      this.sites.push({
        building: t.id,
        kind: 'thing',
        start: t.growth.start,
        seconds: t.growth.seconds,
        floors: 1,
        x: t.at[0],
        y: t.at[1],
        r: Math.max(t.size[0], t.size[1]) / 2,
      })
    this.water = map?.water?.[0]
    this.spread(this.water)
  }
  /** Both banks grow side by side from the first moment to the end: about ten stories at once, spread over the picture, never two in a row in the same corner. Each bank has four corners of its own.
   *  seen: second in which a place comes into the picture (nothing grows where nobody looks); front: how far it lies from the middle of the first picture. The first are companies near the middle, one on each bank by turns; the last ones finish together with the letters, the rocket among them. */
  private spread(water?: P2[], seen?: (s: Site) => number, front?: (s: Site) => number): void {
    const L = this.sites.filter(s => s.kind === 'title'),
      mid = (l: Site[], k: 'x' | 'y'): number => {
        const a = l.map(s => s[k]).sort((p, q) => p - q)
        return a[a.length >> 1] ?? 0
      },
      hx = mid(L, 'x'),
      hy = mid(L, 'y')
    const all = this.sites.filter(s => s.kind !== 'title' && s.kind !== 'thing'),
      own = new Set(water && L.length ? all.filter(s => across(water, hx, hy, s.x, s.y)) : []),
      from = (s: Site): number => (seen ? Math.max(-9, seen(s) - 0.25) : -9)
    this.beyond = own.size
    const deal = (list: Site[], a: number, b: number, late: Site[], first: number): void => {
      const rest = list.filter(s => !late.includes(s)),
        zone = new Map<Site, number>()
      for (const far of [false, true]) {
        const k = rest.filter(s => own.has(s) === far),
          x = mid(k, 'x'),
          y = mid(k, 'y')
        for (const s of k) zone.set(s, (far ? 4 : 0) + (s.x > x ? 1 : 0) + (s.y > y ? 2 : 0))
      }
      const left = new Float64Array(8),
        many = new Float64Array(8),
        n = rest.length + late.length
      for (const s of rest) {
        left[zone.get(s)!]++
        many[zone.get(s)!]++
      }
      let last = -1
      rest.sort((p, q) => (p.building < q.building ? -1 : 1))
      for (let i = 0; rest.length; i++) {
        let best = -1e9,
          k = 0
        const slot = (s: Site): number => a + (b - s.seconds - a) * (n > 1 ? i / (n - 1) : 0)
        rest.forEach((s, j) => {
          const z = zone.get(s)!,
            soon = Math.max(0, from(s) - slot(s)),
            w =
              i < first && front
                ? (s.famous ? 2 : 0) - front(s) - (z < 4 === last < 4 && last >= 0 ? 4 : 0)
                : left[z] / many[z] +
                  (z < 4 !== last < 4 ? 0.06 : 0) -
                  (z === last ? 3 : 0) +
                  (((j * 7) % rest.length) / rest.length) * 0.02
          if (w - soon * 9 > best) {
            best = w - soon * 9
            k = j
          }
        })
        const [s] = rest.splice(k, 1),
          z = zone.get(s)!
        left[z]--
        last = z
        s.start = Math.min(Math.max(slot(s), from(s)), WIDE + 0.3 - s.seconds)
      }
      late.forEach((s, i) => {
        if (s.rocket) {
          s.start = PAD
          s.seconds = TITLE_TO - 3.1 - PAD
        } /* stands ready when its count begins: 3, 2, 1, and off on the hit of the music */ else
          s.start = WIDE + 0.1 * i - s.seconds
      })
    }
    const big = all.filter(s => s.kind === 'company' || s.kind === 'garage'),
      pick = (l: Site[]): Site[] => l.slice(0, 1)
    deal(
      big,
      EARLY,
      WIDE - 0.3,
      [...pick(big.filter(s => s.kind === 'garage').sort((p, q) => q.x - p.x)), ...pick(big.filter(s => s.rocket))],
      front ? 4 : 0,
    )
    deal(
      all.filter(s => s.kind !== 'company' && s.kind !== 'garage'),
      EARLY,
      WIDE - 0.1,
      [],
      0,
    )
  }
  private water?: P2[]
  /** how many stand beyond the water */ beyond = 0
  /** The way of the camera is known: the order follows it. seen: seconds after which a place is in the picture; front: distance from the middle of the first picture, in heights of it. */
  wait(seen: (x: number, y: number, h: number) => number, front: (x: number, y: number) => number): void {
    const m = new Map(this.sites.map(s => [s, seen(s.x, s.y, s.floors * 3.8)]))
    this.spread(
      this.water,
      s => m.get(s)!,
      s => front(s.x, s.y),
    )
  }
  /** Fills out[0..PARTS) for one building at time t (seconds since the start). Returns false while there is nothing yet. */
  at(i: number, t: number, out: Float32Array): boolean {
    const s = this.sites[i],
      u = (t - s.start) / s.seconds
    out.fill(0)
    if (u <= 0) return false
    if (u >= 1.25) {
      out[P.ground] = 1
      out[P.raw] = out[P.front] = s.floors
      out[P.roof] = out[P.sign] = out[P.kick] = 1
      return true
    }
    out[P.ground] = part(u, 0, 0.06)
    out[P.digger] = part(u, 0.02, 0.06) * (1 - part(u, 0.3, 0.36))
    out[P.rods] = over(part(u, 0.06, 0.2))
    const f = part(u, 0.14, 0.82) * s.floors
    const whole = Math.floor(f),
      frac = f - whole
    out[P.raw] = f
    out[P.kick] = whole >= s.floors ? 1 : over(Math.min(1, frac * 1.6))
    out[P.front] = clamp(part(u, 0.14, 0.95) * (s.floors + 1.6) - 1.6, 0, s.floors)
    out[P.crane] = over(part(u, 0.1, 0.2)) * (1 - part(u, 0.9, 0.97))
    out[P.roof] = soft(part(u, 0.84, 1))
    out[P.sign] = part(u, 0.8, 1.2)
    return true
  }
  /** How much of stroke k of n of a sign is drawn when the sign is at p: the strokes start at different moments, not from left to right. */
  stroke(p: number, k: number, n: number): number {
    const o = ((k * 5 + 2) % Math.max(1, n)) / Math.max(1, n)
    return over(clamp((p - o * 0.55) / 0.45, 0, 1), 1.2)
  }
  /** The sun races: about one soft pulse a second, a tenth darker at the most, until the title stands. */
  light(t: number, calm = false): number {
    return calm || t >= TITLE_TO
      ? 1
      : 1 - 0.1 * Math.pow(0.5 - 0.5 * Math.cos(t * Math.PI * 2 * 1.02), 3) * (1 - soft((t - TITLE_TO + 0.8) / 0.8))
  }

  /** How far the camera has glided: the same speed from the first moment on, then a soft stop within half a second. */
  opened(t: number): number {
    const v = 1 / (GLIDE + (WIDE - GLIDE) / 2)
    if (t <= GLIDE) return Math.max(0, t) * v
    const u = Math.min(1, (t - GLIDE) / (WIDE - GLIDE))
    return Math.min(1, v * (GLIDE + (WIDE - GLIDE) * (u - u * u * u + (u * u * u * u) / 2)))
  }
  /** Height of the big letters: 1 while the city grows and stands, 0 = sunk down to the beds of the park. */
  letters(t: number): number {
    return t < 0 ? 1 : 1 - soft((t - STAND - 0.25) / 2.5)
  }
}
