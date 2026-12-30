import type { Rig } from './rig.ts'
import type { BuildingDef } from '../sim/mapformat.ts'
/** The ray through a place of the picture (px, py from the middle in shares of the picture height, up is +): start and direction in out[0..5]. */
export function ray(r: Rig, px: number, py: number, out: Float64Array): void {
  let fx = r.lx - r.ex,
    fy = r.ly - r.ey,
    fz = r.lz - r.ez
  const n = Math.hypot(fx, fy, fz)
  fx /= n
  fy /= n
  fz /= n
  const h = Math.hypot(fx, fy),
    rx = fy / h,
    ry = -fx / h,
    ux = (-fz * fx) / h,
    uy = (-fz * fy) / h // level horizon
  if (r.flat) {
    out[0] = r.ex + (rx * px + ux * py) * r.tall
    out[1] = r.ey + (ry * px + uy * py) * r.tall
    out[2] = r.ez + h * py * r.tall
    out[3] = fx
    out[4] = fy
    out[5] = fz
    return
  }
  const t = 2 * Math.tan(r.fov / 2),
    dx = fx + (rx * px + ux * py) * t,
    dy = fy + (ry * px + uy * py) * t,
    dz = fz + h * py * t,
    m = Math.hypot(dx, dy, dz)
  out[0] = r.ex
  out[1] = r.ey
  out[2] = r.ez
  out[3] = dx / m
  out[4] = dy / m
  out[5] = dz / m
}
/** The place of a point of the city in the picture, as px, py; null: behind the eye. */
export function spot(r: Rig, x: number, y: number, z: number): [number, number] | null {
  let fx = r.lx - r.ex,
    fy = r.ly - r.ey,
    fz = r.lz - r.ez
  const n = Math.hypot(fx, fy, fz)
  fx /= n
  fy /= n
  fz /= n
  const h = Math.hypot(fx, fy),
    rx = fy / h,
    ry = -fx / h,
    dx = x - r.ex,
    dy = y - r.ey,
    dz = z - r.ez,
    a = dx * rx + dy * ry,
    b = (-fz * (dx * fx + dy * fy)) / h + dz * h
  if (r.flat) return [a / r.tall, b / r.tall]
  const d = dx * fx + dy * fy + dz * fz,
    t = 2 * Math.tan(r.fov / 2) * d
  return d > 0.3 ? [a / t, b / t] : null
}
const within = (o: readonly (readonly [number, number])[], x: number, y: number, more: number): boolean => {
  let on = false
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, ay] = o[i],
      [bx, by] = o[j]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on
    const l = (bx - ax) ** 2 + (by - ay) ** 2,
      u = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0
    if ((ax + (bx - ax) * u - x) ** 2 + (ay + (by - ay) * u - y) ** 2 < more * more) return true
  }
  return on
}
/** a click on it opens a card: companies, garages, free plots, and whatever else the map gives a card (the ruin) */ const has =
  (b: BuildingDef): boolean => b.kind === 'company' || b.kind === 'garage' || !!b.card
/** The company or free plot that is meant: what is pointed at, the forecourt around it, or, with `reach` (shares of the picture height), the nearest one beside the place. */
export function meant(r: Rig, B: BuildingDef[], px: number, py: number, reach = 0): BuildingDef | null {
  const one = (x: number, y: number): BuildingDef | null => {
    const h = pick(r, x, y, B)
    if (!h) return null
    const card = (b: BuildingDef | undefined): BuildingDef | null => (b && has(b) ? b : null),
      b = h.building ? card(B.find(b => b.id === h.building)) : null
    if (b) return b
    if (!r.flat && Math.hypot(h.x - r.ex, h.y - r.ey) > 160) return null
    return card(B.find(b => has(b) && within(b.outline, h.x, h.y, h.ground ? 0.5 : 2)))
  }
  const b = one(px, py)
  if (b || !reach) return b
  for (const k of [0.4, 0.7, 1])
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + k,
        b = one(px + Math.cos(a) * reach * k, py + Math.sin(a) * reach * k)
      if (b) return b
    }
  return null
}
export interface Hit {
  building: string
  x: number
  y: number
  z: number
  ground: boolean
}
const R = new Float64Array(6)
/** What the visitor points at: a building, the ground, or nothing (sky). Trees do not count. */
export function pick(r: Rig, px: number, py: number, B?: BuildingDef[]): Hit | null {
  const pad = B?.find(
    b => b.launch,
  ) /* high up there is only the tower, not the whole ground plan: what lies behind it can be meant */
  ray(r, px, py, R)
  let s = 0
  if (R[2] > 60 && R[5] < 0) s = (R[2] - 60) / -R[5]
  for (let i = 0; i < 1600; i++, s += 0.4) {
    const x = R[0] + R[3] * s,
      y = R[1] + R[4] * s,
      z = R[2] + R[5] * s
    if (z <= 0.05) return { building: '', x, y, z: 0, ground: true }
    if (z > 70) return null
    const b = r.solid.at(x, y, z)
    if (b && pad && b === pad.id && z > 26 && Math.hypot(x - pad.launch!.at![0], y - pad.launch!.at![1]) > 15) continue
    if (b && !b.startsWith('tree ')) return { building: b, x, y, z, ground: false }
  }
  return null
}
