import type { BuildingDef } from '../sim/mapformat.ts'
import { centroid, clamp, wrap } from '../sim/geom.ts'
/** Google's campus: a big figure that greets the cab, a star that turns and glows, a screen with own pictures in turn. */
export const HELLO = 3.4,
  NEAR = 55,
  PICTURE = 7,
  FADE = 0.8
export class Campus {
  readonly building: string
  /** x, y, height above ground, direction it looks */ readonly figure: [number, number, number, number]
  readonly star: [number, number, number]
  readonly screen: [number, number, number, number]
  /** the head's turn against the body; the waving arm, 0 hangs, 1 fully up, plus a swing */ head = 0
  arm = 0
  swing = 0
  private turn = 0
  private since = -1e9
  private last = -1e9
  /** star: turn in radians, glow 0 to 1; screen: picture now, next, and how far over */ starTurn = 0
  glow = 0
  now = 0
  next = 0
  mix = 0
  constructor(b: BuildingDef) {
    this.building = b.id
    const c = b.campus!,
      m = centroid(b.outline),
      z = b.height + 0.5
    this.figure = c.figure ?? [m[0] - 13, m[1] - 8, z, -Math.PI / 4]
    this.star = c.star ?? [m[0] + 13, m[1] + 8, z + 6]
    this.screen = c.screen ?? [m[0] + 12, m[1] - 9, z, -Math.PI / 4]
  }
  poke(t: number): boolean {
    if (t - this.since < HELLO) return false
    this.since = this.last = t
    return true
  }
  /** x, y: the cab */
  step(dt: number, t: number, x: number, y: number): void {
    const F = this.figure,
      dx = x - F[0],
      dy = y - F[1],
      d = Math.hypot(dx, dy)
    if (d < NEAR && t - this.last > 25) this.poke(t)
    else if (d < NEAR && t - this.since > HELLO) this.last = Math.max(this.last, t - 15) // greets again only when the cab has been away for a while
    const want = d < NEAR * 1.7 ? clamp(wrap(Math.atan2(dy, dx) - F[3]), -1.2, 1.2) : 0,
      a = (want - this.head) * 4 - this.turn * 4
    this.turn = clamp(this.turn + a * dt, -0.7, 0.7)
    this.head += this.turn * dt
    const q = t - this.since,
      up = q < 0 || q > HELLO ? 0 : Math.min(1, q / 0.6, (HELLO - q) / 0.6),
      s = up * up * (3 - 2 * up)
    this.arm = s
    this.swing = s * Math.sin(q * 7) * 0.32
    this.starTurn = (t * 0.35) % (Math.PI * 2)
    this.glow = 0.5 - 0.5 * Math.cos(t * 0.9)
    const p = t / PICTURE,
      i = Math.floor(p),
      f = (p - i) * PICTURE
    this.now = i
    this.next = i + 1
    const e = clamp((f - PICTURE + FADE) / FADE, 0, 1)
    this.mix = e * e * (3 - 2 * e)
  }
}
