import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { P2 } from '../sim/mapformat.ts'
import type { Field } from '../sim/field.ts'
import { lineAt, type Line } from '../sim/geom.ts'

/** Placeholder shapes. Everything here goes away when the rendered or baked city is there. */
export const flat = (p: number[], z: number): T.BufferGeometry => {
  const n = p.length / 2,
    a = new Float32Array(n * 3),
    b = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    a[i * 3] = p[i * 2]
    a[i * 3 + 1] = p[i * 2 + 1]
    a[i * 3 + 2] = z
    b[i * 3 + 2] = 1
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(a, 3))
  g.setAttribute('normal', new T.BufferAttribute(b, 3))
  return g
}
/** The area where the distance picture is greater than `v`, with a smooth edge; in tiles of `tile` cells, so that only those in the picture are drawn. Full ground becomes few big rectangles. */
export function area(
  f: Field,
  v: number,
  z: number,
  skip: (piece: number, x: number, y: number) => boolean,
  tile = 200,
): T.BufferGeometry[] {
  const all: T.BufferGeometry[] = [],
    c = f.cell,
    used = new Uint8Array(f.w * f.h),
    full = (q: number): boolean =>
      !used[q] &&
      f.d[q] > v &&
      f.d[q + 1] > v &&
      f.d[q + f.w] > v &&
      f.d[q + f.w + 1] > v &&
      !skip(f.piece[q], f.x0 + ((q % f.w) + 0.5) * c, f.y0 + (Math.floor(q / f.w) + 0.5) * c)
  for (let J = 0; J < f.h - 1; J += tile)
    for (let I = 0; I < f.w - 1; I += tile) {
      const o: number[] = [],
        tri = (...q: number[]): void => {
          o.push(...q)
        },
        w = Math.min(f.w - 1, I + tile),
        h = Math.min(f.h - 1, J + tile)
      for (let j = J; j < h; j++)
        for (let i = I; i < w; i++) {
          const k = j * f.w + i,
            x = f.x0 + i * c,
            y = f.y0 + j * c
          if (used[k]) continue
          if (full(k)) {
            let m = 1,
              n = 1
            while (i + m < w && full(k + m)) m++
            for (; j + n < h; n++) {
              let ok = true
              for (let q = 0; q < m && ok; q++) ok = full(k + n * f.w + q)
              if (!ok) break
            }
            for (let r = 0; r < n; r++) used.fill(1, k + r * f.w, k + r * f.w + m)
            const X = x + m * c + 0.03,
              Y = y + n * c + 0.03
            tri(x, y, X, y, X, Y, x, y, X, Y, x, Y)
            continue
          }
          if (skip(f.piece[k], x + c / 2, y + c / 2)) continue
          const d = [f.d[k] - v, f.d[k + 1] - v, f.d[k + f.w + 1] - v, f.d[k + f.w] - v],
            X = [x, x + c, x + c, x],
            Y = [y, y, y + c, y + c],
            p: number[] = []
          for (let a = 0; a < 4; a++) {
            const b = (a + 1) % 4
            if (d[a] > 0) p.push(X[a], Y[a])
            if (d[a] > 0 !== d[b] > 0) {
              const t = d[a] / (d[a] - d[b])
              p.push(X[a] + (X[b] - X[a]) * t, Y[a] + (Y[b] - Y[a]) * t)
            }
          }
          for (let a = 1; a + 1 < p.length / 2; a++) tri(p[0], p[1], p[a * 2], p[a * 2 + 1], p[a * 2 + 2], p[a * 2 + 3])
        }
      if (o.length) all.push(flat(o, z))
    }
  return all
}
/** A strip along a line from s0 to s1, from `a` to `b` metres to the right. */
export function strip(l: Line, s0: number, s1: number, a: number, b: number, up = 0, step = 2): T.BufferGeometry {
  const n = Math.max(1, Math.ceil((s1 - s0) / step)),
    p: number[] = []
  let q = lineAt(l, s0)
  const at = (r: number, k: typeof q): [number, number, number] => [
    k[0] + Math.sin(k[3]) * r,
    k[1] - Math.cos(k[3]) * r,
    k[2] + up,
  ]
  for (let i = 1; i <= n; i++) {
    const w = lineAt(l, s0 + ((s1 - s0) * i) / n)
    p.push(...at(b, q), ...at(b, w), ...at(a, w), ...at(b, q), ...at(a, w), ...at(a, q))
    q = w
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.computeVertexNormals()
  return g
}
export const merge = (g: T.BufferGeometry[]): T.BufferGeometry =>
  mergeGeometries(
    g.map(q => {
      const r = q.index ? q.toNonIndexed() : q
      r.deleteAttribute('uv')
      return r
    }),
  )!
export const paint = (g: T.BufferGeometry, c: number): T.BufferGeometry => {
  const q = g.index ? g.toNonIndexed() : g,
    n = q.attributes.position.count,
    k = new T.Color(c),
    a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3)
  q.setAttribute('color', new T.BufferAttribute(a, 3))
  q.deleteAttribute('uv')
  return q
}
export const box = (
  x: number,
  y: number,
  z: number,
  a: number,
  b: number,
  c: number,
  col: number,
  taper = 1,
): T.BufferGeometry => {
  const g = new T.BoxGeometry(a, b, c),
    p = g.attributes.position
  if (taper !== 1)
    for (let i = 0; i < p.count; i++)
      if (p.getZ(i) > 0) p.setXY(i, p.getX(i) * taper, p.getY(i) * (taper + (1 - taper) * 0.5))
  g.translate(x, y, z)
  g.computeVertexNormals()
  return paint(g, col)
}
const wheel = (x: number, y: number, r: number): T.BufferGeometry =>
  paint(new T.CylinderGeometry(r, r, 0.22, 12).translate(x, y, r), 0x1b1b1b)
/** A car as a few blocks, for its shadow and for far away. White parts take the colour of the single car. */
export function block(l: number, w: number): T.BufferGeometry {
  const dark = 0x23282e
  return join([
    box(0, 0, 0.55, l * 2, w * 2, 0.62, 0xffffff),
    box(-l * 0.16, 0, 1.12, l * 1.2, w * 1.72, 0.54, dark, 0.74),
    box(-l * 0.16, 0, 1.4, l * 0.86, w * 1.34, 0.06, 0xffffff),
    box(0, 0, 0.2, l * 1.5, w * 1.96, 0.28, 0x1b1b1b),
    box(l - 0.02, 0, 0.66, 0.08, w * 1.6, 0.14, 0xfff6d8),
    box(-l + 0.02, 0, 0.7, 0.08, w * 1.6, 0.14, 0xd3261c),
  ])
}
/** A car as it looks close by: 1 saloon, 2 small one, 3 tall one. The body is one bevelled shape with arches for the wheels; rims, windows between posts, lamps, bumpers, mirrors. */
export function car(l: number, w: number, kind: number): T.BufferGeometry {
  const dark = 0x23282e,
    W = 0xffffff,
    up = kind === 3 ? 0.13 : 0,
    ax = l * 0.62,
    R = 0.35 + up * 0.3,
    arch = R + 0.09,
    belt = 0.84 + up,
    roof = 1.38 + up * 1.7,
    V = (x: number, y: number): T.Vector2 => new T.Vector2(x, y),
    lines = [-l, l],
    p: T.BufferGeometry[] = []
  // side view: nose to the right
  const s = new T.Shape(),
    low = 0.24 + up * 0.5,
    open = Math.asin((R + 0.02 - low) / arch)
  s.moveTo(-l + 0.07, low + 0.06)
  s.lineTo(-ax - arch * Math.cos(open), low)
  s.absarc(-ax, R + 0.02, arch, Math.PI + open, -open, true)
  s.lineTo(ax - arch * Math.cos(open), low)
  s.absarc(ax, R + 0.02, arch, Math.PI + open, -open, true)
  s.lineTo(l - 0.06, low + 0.06)
  s.lineTo(l, 0.5 + up)
  s.lineTo(l - 0.1, 0.68 + up)
  s.lineTo(l * 0.5, belt - 0.04)
  const tail =
    kind === 1
      ? [V(-l * 0.72, belt), V(-l + 0.06, belt - 0.05), V(-l, 0.56 + up)]
      : [V(-l * 0.9, belt), V(-l + 0.03, belt - 0.12), V(-l, 0.54 + up)]
  for (const q of tail) s.lineTo(q.x, q.y)
  const slab = (h: T.Shape, wide: number, c: number, bevel: number): T.BufferGeometry => {
    const g = new T.ExtrudeGeometry(h, {
      depth: wide - bevel * 2,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel * 0.7,
      bevelOffset: -bevel * 0.7,
      bevelSegments: 2,
      curveSegments: 6,
    })
    g.translate(0, 0, -(wide - bevel * 2) / 2)
    g.rotateX(Math.PI / 2)
    return paint(g, c)
  }
  p.push(slab(s, w * 2, W, 0.07), box(0, 0, low + 0.16, l * 1.6, w * 1.5, 0.3, 0x15171a))
  // windows: a dark body that grows narrower upwards, posts and roof in the colour of the car
  const f0 = l * 0.46,
    f1 = l * 0.1,
    b1 = kind === 1 ? -l * 0.48 : kind === 2 ? -l * 0.62 : -l * 0.74,
    b0 = kind === 1 ? -l * 0.76 : -l * 0.92,
    narrow = (g: T.BufferGeometry): T.BufferGeometry => {
      const a = g.attributes.position
      for (let i = 0; i < a.count; i++) {
        const z = a.getZ(i)
        if (z > belt) a.setY(i, a.getY(i) * (1 - (0.2 * (z - belt)) / (roof - belt)))
      }
      g.computeVertexNormals()
      return g
    }
  const quad = (a: [number, number][]): T.Shape => {
      const q = new T.Shape()
      a.forEach(([x, z], i) => {
        if (i) q.lineTo(x, z)
        else q.moveTo(x, z)
      })
      return q
    },
    post = (x0: number, x1: number, t: number): T.BufferGeometry =>
      narrow(
        slab(
          quad([
            [x0 - t, belt - 0.03],
            [x0 + t, belt - 0.03],
            [x1 + t, roof - 0.02],
            [x1 - t, roof - 0.02],
          ]),
          w * 1.84,
          W,
          0,
        ),
      )
  p.push(
    narrow(
      slab(
        quad([
          [b0 + 0.04, belt - 0.05],
          [f0 - 0.04, belt - 0.05],
          [f1, roof - 0.03],
          [b1, roof - 0.03],
        ]),
        w * 1.79,
        dark,
        0.03,
      ),
    ),
    post(f0, f1 + 0.03, 0.05),
    post(-l * 0.14, -l * 0.16, 0.05),
    post(b0, b1 - 0.02, kind === 1 ? 0.07 : 0.1),
    narrow(
      slab(
        quad([
          [b1 - 0.07, roof - 0.06],
          [f1 + 0.09, roof - 0.06],
          [f1 - 0.02, roof + 0.03],
          [b1 + 0.06, roof + 0.03],
        ]),
        w * 1.86,
        W,
        0.03,
      ),
    ),
  )
  for (const x of [ax, -ax])
    for (const y of [1, -1]) {
      const at = (r: number, d: number, c: number, o: number, n: number): T.BufferGeometry =>
        paint(new T.CylinderGeometry(r, r, d, n).translate(x, y * (w - o), R), c)
      p.push(
        at(R, 0.24, 0x191a1c, 0.13, 14),
        at(R * 0.62, 0.02, 0xc9ccd0, 0.002, 10),
        at(R * 0.2, 0.03, 0x4a4e54, -0.002, 6),
      )
    }
  for (const y of [1, -1])
    p.push(
      box(l - 0.05, y * w * 0.68, 0.62 + up, 0.12, w * 0.42, 0.13, 0xfff6d8),
      box(-l + 0.04, y * w * 0.7, 0.7 + up, 0.1, w * 0.4, 0.14, 0xd3261c),
      box(l * 0.37, y * (w + 0.07), belt + 0.06, 0.12, 0.16, 0.12, W),
    )
  for (const x of lines) p.push(box(x * 0.985, 0, low + 0.12, 0.1, w * 1.55, 0.13, 0x2b2f35))
  p.push(
    box(l - 0.015, 0, 0.5 + up, 0.05, w * 0.7, 0.1, dark),
    box(-l + 0.005, 0, 0.5 + up, 0.04, 0.46, 0.12, 0xf1f1ee),
  )
  return join(p)
}
export const join = (g: T.BufferGeometry[]): T.BufferGeometry => mergeGeometries(g)!
/** The two-seat cab: body with a falling back, and one door that stands on its own (hinge at the front, swings up). */
export function cab(): {
  body: T.BufferGeometry
  door: T.BufferGeometry
  glass: T.BufferGeometry
  hinge: [number, number, number]
} {
  const gold = 0xd9a32a,
    dark = 0x20242a,
    side = (pts: P2[], y0: number, y1: number, c: number): T.BufferGeometry => {
      const s = new T.Shape(pts.map(p => new T.Vector2(p[0], p[1]))),
        g = new T.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false })
      g.rotateX(Math.PI / 2)
      g.translate(0, y1, 0)
      return paint(g, c)
    }
  const low: P2[] = [
      [-2.15, 0.32],
      [2.1, 0.3],
      [2.15, 0.55],
      [1.75, 0.74],
      [0.75, 0.86],
      [-1.2, 0.92],
      [-2.1, 0.8],
    ],
    top: P2[] = [
      [0.22, 1.27],
      [0.2, 1.32],
      [-0.35, 1.38],
      [-1.85, 0.9],
      [-1.7, 0.88],
      [-0.35, 1.32],
    ]
  const body = join([
    side(low, -0.93, -0.72, gold),
    side(low, 0.72, 0.93, gold),
    side(
      [
        [-2.1, 0.3],
        [-0.75, 0.3],
        [-0.75, 0.9],
        [-1.9, 0.85],
      ],
      -0.72,
      0.72,
      gold,
    ),
    side(
      [
        [0.75, 0.3],
        [2.08, 0.3],
        [2.1, 0.55],
        [1.7, 0.74],
        [0.75, 0.84],
      ],
      -0.72,
      0.72,
      gold,
    ),
    side(
      [
        [-0.75, 0.28],
        [0.75, 0.28],
        [0.75, 0.36],
        [-0.75, 0.36],
      ],
      -0.72,
      0.72,
      0x3a332c,
    ),
    side(top, -0.13, 0.13, gold),
    side(
      [
        [1.12, 0.82],
        [1.08, 0.86],
        [0.2, 1.31],
        [0.2, 1.27],
      ],
      -0.86,
      -0.8,
      dark,
    ),
    side(
      [
        [1.12, 0.82],
        [1.08, 0.86],
        [0.2, 1.31],
        [0.2, 1.27],
      ],
      0.8,
      0.86,
      dark,
    ),
    box(0.2, 0, 1.29, 0.06, 1.6, 0.05, dark),
    side(
      [
        [0.78, 0.5],
        [1.1, 0.5],
        [1.1, 0.85],
        [0.84, 0.86],
        [0.76, 0.78],
      ],
      -0.72,
      0.72,
      0xcfc2ac,
    ),
    box(-0.35, 0, 0.55, 0.5, 1.3, 0.3, 0xd9cdb8),
    box(-0.62, 0, 0.82, 0.16, 1.3, 0.62, 0xd9cdb8),
    box(0.735, 0, 0.955, 0.02, 0.47, 0.3, 0x111418),
    side(
      [
        [-0.72, 0.9],
        [-0.35, 1.34],
        [-1.7, 0.9],
      ],
      -0.7,
      0.7,
      dark,
    ),
    wheel(1.35, 0.84, 0.38),
    wheel(1.35, -0.84, 0.38),
    wheel(-1.35, 0.84, 0.38),
    wheel(-1.35, -0.84, 0.38),
    box(2.12, 0, 0.56, 0.06, 1.6, 0.05, 0xffffff),
    box(-2.12, 0, 0.74, 0.06, 1.6, 0.05, 0xe02418),
  ])
  const h: [number, number, number] = [0.95, 0.7, 0.95],
    door = side(
      [
        [-0.7, 0.4],
        [0.85, 0.38],
        [0.85, 0.84],
        [-0.7, 0.9],
      ],
      0.9,
      0.95,
      gold,
    ),
    glass = side(
      [
        [0.95, 0.86],
        [0.2, 1.28],
        [-0.35, 1.33],
        [-0.7, 0.92],
      ],
      0.01,
      0.8,
      dark,
    )
  for (const g of [door, glass]) g.translate(-h[0], -h[1], -h[2])
  return { body, door, glass, hinge: h }
}
export const person = (): T.BufferGeometry =>
  join([
    box(0, 0.09, 0.38, 0.16, 0.14, 0.76, 0x3a4250),
    box(0, -0.09, 0.38, 0.16, 0.14, 0.76, 0x3a4250),
    box(0, 0, 1.05, 0.24, 0.42, 0.6, 0xffffff),
    paint(new T.IcosahedronGeometry(0.15, 1).translate(0, 0, 1.52), 0xc99a78),
  ])
/** far: for trees only a few pixels high */
export const tree = (far = false): T.BufferGeometry =>
  join([
    paint(
      new T.CylinderGeometry(0.13, 0.19, 2.2, far ? 3 : 5, 1, far).rotateX(Math.PI / 2).translate(0, 0, 1.1),
      0x7a5a3c,
    ),
    paint(
      (far ? new T.IcosahedronGeometry(2.02, 0) : new T.IcosahedronGeometry(1.9, 1))
        .scale(1, 1, 1.15)
        .translate(0, 0, 3.6),
      0xffffff,
    ),
  ])
export function prism(p: P2[], h: number, grow = 0, holes: P2[][] = []): T.BufferGeometry {
  let x = 0,
    y = 0
  for (const q of p) {
    x += q[0] / p.length
    y += q[1] / p.length
  }
  const s = new T.Shape(
    p.map(q => {
      const dx = q[0] - x,
        dy = q[1] - y,
        d = Math.hypot(dx, dy) || 1
      return new T.Vector2(q[0] + (dx / d) * grow, q[1] + (dy / d) * grow)
    }),
  )
  for (const q of holes) s.holes.push(new T.Path(q.map(v => new T.Vector2(v[0], v[1]))))
  const g = new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: false })
  g.deleteAttribute('uv')
  return g.index ? g.toNonIndexed() : g
}
