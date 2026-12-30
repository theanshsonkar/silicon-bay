import { clamp, wrap } from '../sim/geom.ts'
import { soft } from '../show/growth.ts'

/** One picture as seven numbers that can be mixed without surprises: the point looked at, direction and slope of the look, the height of the picture at that point (as logarithm) and the angle of view (as logarithm).
 *  A far eye with a narrow lens and a near eye with a wide one are the same thing here: that is how the flat picture from above turns into the normal one without a cut. */
export const SHOT = 7,
  NARROW = 0.06
/** no flight turns faster than this, radians in a second */ const QUICK = 1.6
/** High over the city a flight only comes nearer, in the very direction of the picture from above: there the whole city is in the picture, and only for this one direction is everything known that cannot be seen. It turns, tilts and opens the lens when the picture has become about 170 m high. Shares of the way: where that begins at the latest, and where the turn ends. A wide turn begins earlier, or it would be too quick. */ const HOLD = 0.28,
  TURNED = 0.93
export type Shot = Float64Array
export const shot = (): Shot => new Float64Array(SHOT)
export function toShot(
  ex: number,
  ey: number,
  ez: number,
  lx: number,
  ly: number,
  lz: number,
  fov: number,
  tall: number,
  out: Shot,
): Shot {
  const dx = lx - ex,
    dy = ly - ey,
    dz = lz - ez,
    h = Math.hypot(dx, dy)
  out[0] = lx
  out[1] = ly
  out[2] = lz
  out[3] = Math.atan2(dy, dx)
  out[4] = Math.atan2(-dz, h)
  out[5] = Math.log(tall > 0 ? tall : 2 * Math.hypot(h, dz) * Math.tan(fov / 2))
  out[6] = Math.log(tall > 0 ? NARROW : fov)
  return out
}
/** Way of the eye from one picture to another. The goal may move all the time: it is given anew for every picture. */
export class Flight {
  /** seconds so far and in all */ t = 0
  time: number
  private from: Shot
  private speed: Shot
  private cx: number
  private cy: number
  private ch: number
  private withCab: boolean
  /** down: out of the sky to the cab; up: the other way; even: neither */ kind: 'down' | 'up' | 'even'
  /** extra slope in the middle: first up and over the roofs, then down */ lift = 0
  private hold = 0
  /** extra height for a long way sideways */ private hump = 0
  /** the turn that is left to do; followed from picture to picture, so that it never flips over at half a circle */ private arc =
    NaN
  readonly out = shot()
  constructor(from: Shot, to: Shot, speed: Shot | null, cab: { x: number; y: number; h: number }, withCab: boolean) {
    this.from = from.slice()
    this.speed = speed ? speed.slice() : shot()
    this.cx = cab.x
    this.cy = cab.y
    this.ch = cab.h
    this.withCab = withCab
    const dz = to[5] - from[5],
      turn = Math.abs(wrap(to[3] - from[3])),
      side = Math.hypot(to[0] - from[0], to[1] - from[1]),
      big = Math.exp(Math.max(to[5], from[5]))
    this.kind = dz < -1 ? 'down' : dz > 1 ? 'up' : 'even'
    this.time =
      this.kind === 'even'
        ? clamp(0.6 + 0.3 * Math.abs(dz) + (0.35 * side) / big + (0.5 * turn) / Math.PI, 0.6, 1.9)
        : clamp(1.15 + 0.27 * Math.abs(dz) + (0.5 * turn) / Math.PI, 1.5, 2.6)
    this.hold = clamp(TURNED - (turn * 1.6) / QUICK / 2.9, 0, HOLD)
    this.time = Math.max(
      this.time,
      Math.min(2.9, (turn * (this.kind === 'even' ? 1 : 1 / (TURNED - this.hold)) * 1.5) / QUICK),
    ) // a wide turn takes its time: nobody gets dizzy
    if (this.kind === 'even') this.hump = Math.max(0, Math.log(side / big / 1.1)) * 0.8
  }
  /** Is the picture in t seconds still the one from above, only nearer? */ holds(t: number): boolean {
    return this.kind === 'up' || (this.kind === 'down' && t / this.time < this.hold)
  }
  /** Before the flight begins for real (it has been tried out). */ reset(): void {
    this.arc = NaN
  }
  /** Would the picture run too fast (k > 1)? Then the flight takes that much longer, three seconds at most. */ slow(
    k: number,
  ): void {
    if (k > 1) this.time = Math.max(this.time, Math.min(2.95, this.time * k))
  }
  /** Picture after t seconds, with the goal and the cab as they are then. */
  at(t: number, to: Shot, cx: number, cy: number, ch: number): Shot {
    const o = this.out,
      hold = this.hold,
      f = this.from,
      u = clamp(t / this.time, 0, 1),
      s = soft(u),
      up = this.kind === 'up',
      way = up ? 1 - u : u,
      turn =
        this.kind === 'even' ? s : up ? 1 - soft((way - hold) / (TURNED - hold)) : soft((way - hold) / (TURNED - hold)),
      slope = this.kind === 'even' ? s : up ? 1 - soft((way - hold) / (1 - hold)) : soft((way - hold) / (1 - hold)),
      rest = this.speed,
      m = t * (1 - u) ** 3
    let x = f[0],
      y = f[1],
      a = f[3]
    if (this.withCab) {
      const d = ch - this.ch,
        c = Math.cos(d),
        q = Math.sin(d),
        dx = x - this.cx,
        dy = y - this.cy
      x = cx + dx * c - dy * q
      y = cy + dx * q + dy * c
      a += d
    }
    const l = f[5] + (to[5] - f[5]) * s,
      z0 = Math.exp(f[5]),
      z1 = Math.exp(to[5]),
      k = this.kind === 'even' ? s : (z0 - Math.exp(l)) / (z0 - z1),
      over =
        this.kind === 'even'
          ? Math.sin(Math.PI * way ** 1.4) ** 2
          : way > hold
            ? Math.sin(Math.PI * ((way - hold) / (1 - hold)) ** 1.2) ** 2
            : 0 // sideways mostly while still high: then nothing rushes past
    const arc = wrap(to[3] - a)
    this.arc = isNaN(this.arc) ? arc : this.arc + wrap(arc - this.arc)
    o[0] = x + (to[0] - x) * k + rest[0] * m
    o[1] = y + (to[1] - y) * k + rest[1] * m
    o[2] = f[2] + (to[2] - f[2]) * k + rest[2] * m
    o[3] = a + this.arc * turn + rest[3] * m
    o[4] = Math.min(1.42, f[4] + (to[4] - f[4]) * slope + rest[4] * m + this.lift * over)
    o[5] = l + rest[5] * m + this.hump * Math.sin(Math.PI * u) ** 2
    o[6] = f[6] + (to[6] - f[6]) * slope + rest[6] * m
    return o
  }
}
/** How far the farthest of four points, half way to the corners, runs across the picture from a to b, in heights of it. */
export function runs(a: Shot, b: Shot): number {
  const H = Math.exp(a[5]) * 0.25,
    t = Math.tan(Math.exp(b[6]) / 2),
    D = Math.exp(b[5]) / 2 / t,
    ca = Math.cos(a[3]),
    sa = Math.sin(a[3]),
    cb = Math.cos(b[3]),
    sb = Math.sin(b[3]),
    ka = Math.cos(a[4]),
    la = Math.sin(a[4]),
    kb = Math.cos(b[4]),
    lb = Math.sin(b[4])
  let most = 0
  for (let i = 0; i < 4; i++) {
    const u = i & 1 ? H : -H,
      v = i & 2 ? H : -H,
      x = a[0] - b[0] + sa * u + ca * la * v,
      y = a[1] - b[1] - ca * u + sa * la * v,
      z = a[2] - b[2] + ka * v,
      deep = D + x * cb * kb + y * sb * kb - z * lb
    if (deep < 0.1) return 9
    const w = 2 * t * deep
    most = Math.max(
      most,
      Math.hypot(
        (x * sb - y * cb) / w - (i & 1 ? 0.25 : -0.25),
        (x * cb * lb + y * sb * lb + z * kb) / w - (i & 2 ? 0.25 : -0.25),
      ),
    )
  }
  return most
}
/** Eye of a picture: x, y, z */
export function eye(s: Shot, out: Float64Array): Float64Array {
  const d = Math.exp(s[5]) / 2 / Math.tan(Math.exp(s[6]) / 2),
    c = Math.cos(s[4]) * d
  out[0] = s[0] - Math.cos(s[3]) * c
  out[1] = s[1] - Math.sin(s[3]) * c
  out[2] = s[2] + Math.sin(s[4]) * d
  return out
}
