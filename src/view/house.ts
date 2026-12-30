import * as T from 'three'
import type { BuildingDef } from '../sim/mapformat.ts'
import { prism } from './shapes.ts'
const PLOT = [0xf0e8d8, 0xe9d9c2, 0xe6e2d8, 0xdfe5e4, 0xf1ddcf, 0xe2ddcb]
/** Placeholder house in growth groups: ground plate, then for every floor raw slab and front, then the roof. */
export function house(
  q: BuildingDef,
  k: number,
  s: { start: number; seconds: number; x: number; y: number },
): T.BufferGeometry[] {
  if (q.body)
    return q.body.flatMap(b =>
      house(
        {
          ...q,
          body: undefined,
          height: b.top,
          outline: (
            [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
            ] as const
          ).map(([u, v]) => [b.at[0] + (u * b.size[0]) / 2, b.at[1] + (v * b.size[1]) / 2] as [number, number]),
        },
        k,
        s,
      ),
    )
  const free = q.state === 'free',
    low = !!q.launch || free,
    small = q.kind === 'house' || q.kind === 'title',
    n = low ? 0 : small ? 1 : Math.min(8, Math.max(1, Math.round(q.height / 3.8))),
    h = q.height / Math.max(1, n),
    groups = low ? 1 : small ? 2 : 2 * n + 2,
    out: T.BufferGeometry[] = [],
    wall = new T.Color(
      q.kind === 'title'
        ? 0xe0301e
        : q.kind === 'house'
          ? 0xcf8f6c
          : q.kind === 'garage'
            ? 0xb5573c
            : PLOT[k % PLOT.length],
    ),
    glass = new T.Color(q.kind === 'filler' ? 0x8f8a7e : 0x5d6b73),
    roof = wall.clone().multiplyScalar(0.86)
  const add = (g: T.BufferGeometry, group: number, foot: number, c: T.Color): void => {
    const m = g.attributes.position.count,
      col = new Float32Array(m * 3),
      grow = new Float32Array(m * 2),
      site = new Float32Array(m * 3),
      at = new Float32Array(m * 2)
    for (let i = 0; i < m; i++) {
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
      grow[i * 2] = group
      grow[i * 2 + 1] = foot
      site[i * 3] = s.start
      site[i * 3 + 1] = s.seconds
      site[i * 3 + 2] = groups
      at[i * 2] = s.x
      at[i * 2 + 1] = s.y
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3))
    g.setAttribute('grow', new T.BufferAttribute(grow, 2))
    g.setAttribute('site', new T.BufferAttribute(site, 3))
    g.setAttribute('siteAt', new T.BufferAttribute(at, 2))
    out.push(g)
  }
  if (q.kind !== 'title')
    add(prism(q.outline, 0.22, q.kind === 'company' ? 0 : 0.5), 0, 0, new T.Color(free ? 0xd9d2a8 : 0xd8cfbf))
  if (low) return out
  if (q.kind === 'title') {
    /* dark sides, bright faces: read at a glance */ add(
      prism(q.outline, q.height - 0.3, 0, q.holes),
      1,
      0,
      new T.Color(0x9a1a10),
    )
    const lid = prism(q.outline, 0.3, 0, q.holes)
    lid.translate(0, 0, q.height - 0.3)
    add(lid, 1, 0, new T.Color(0xf23a28))
    return out
  }
  if (small) {
    add(prism(q.outline, q.height, 0, q.holes), 1, 0, wall)
    return out
  }
  for (let i = 0; i < n; i++) {
    const a = prism(q.outline, h, -0.9)
    a.translate(0, 0, i * h)
    add(a, 1 + i * 2, i * h, glass)
    const b = prism(q.outline, h * 0.46, -0.6)
    b.translate(0, 0, i * h + h * 0.54)
    add(b, 2 + i * 2, i * h + h * 0.54, wall)
  }
  const r = prism(q.outline, 0.5, -0.4)
  r.translate(0, 0, q.height)
  add(r, groups - 1, q.height, roof)
  return out
}
