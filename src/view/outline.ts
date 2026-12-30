import * as T from 'three'
/** Where a picture of numbers crosses a value, as closed outlines, smoothed and with few points; then triangles from them. A road net becomes a few thousand triangles instead of one or two for every cell. */
export interface Grid {
  d: ArrayLike<number>
  w: number
  h: number
  x0: number
  y0: number
  cell: number
}
type Loop = [number, number][]
export function outlines(f: Grid, v: number, slack = 0.02): Loop[] {
  const { w, h, d, x0, y0, cell: c } = f,
    next = new Map<number, number>(),
    P = new Map<number, [number, number]>()
  /** crossing on the side to the right (0) or upwards (1) of a point of the grid */ const id = (
    i: number,
    j: number,
    up: number,
  ): number => {
    const k = (j * w + i) * 2 + up
    if (!P.has(k)) {
      const a = d[j * w + i] - v,
        b = d[up ? (j + 1) * w + i : j * w + i + 1] - v,
        t = Math.min(0.999, Math.max(0.001, a / (a - b)))
      P.set(k, [x0 + (i + (up ? 0 : t)) * c, y0 + (j + (up ? t : 0)) * c])
    }
    return k
  }
  for (let j = 0; j < h - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const k = j * w + i,
        A = d[k] > v ? 1 : 0,
        B = d[k + 1] > v ? 2 : 0,
        C = d[k + w + 1] > v ? 4 : 0,
        D = d[k + w] > v ? 8 : 0,
        m = A | B | C | D
      if (m === 0 || m === 15) continue
      const S = (): number => id(i, j, 0),
        E = (): number => id(i + 1, j, 1),
        N = (): number => id(i, j + 1, 0),
        W = (): number => id(i, j, 1),
        go = (a: number, b: number): void => {
          next.set(a, b)
        } // the full side lies to the left
      switch (m) {
        case 1:
          go(S(), W())
          break
        case 2:
          go(E(), S())
          break
        case 3:
          go(E(), W())
          break
        case 4:
          go(N(), E())
          break
        case 6:
          go(N(), S())
          break
        case 7:
          go(N(), W())
          break
        case 8:
          go(W(), N())
          break
        case 9:
          go(S(), N())
          break
        case 11:
          go(E(), N())
          break
        case 12:
          go(W(), E())
          break
        case 13:
          go(S(), E())
          break
        case 14:
          go(W(), S())
          break
        default: {
          const full = d[k] + d[k + 1] + d[k + w] + d[k + w + 1] > 4 * v
          if (m === 5) {
            if (full) {
              go(S(), E())
              go(N(), W())
            } else {
              go(S(), W())
              go(N(), E())
            }
          } else if (full) {
            go(W(), S())
            go(E(), N())
          } else {
            go(E(), S())
            go(W(), N())
          }
        }
      }
    }
  const all: Loop[] = []
  while (next.size) {
    const first = next.keys().next().value as number
    let k = first
    const l: Loop = []
    for (;;) {
      const n = next.get(k)
      if (n === undefined) break
      next.delete(k)
      l.push(P.get(k)!)
      k = n
      if (k === first) break
    }
    if (k === first && l.length > 5) all.push(thin(smooth(l), slack))
  }
  return all.filter(l => l.length > 2)
}
/** takes the steps of the grid out: every point goes to the middle of its neighbours twice, then a little back, so that corners do not shrink */
function smooth(l: Loop): Loop {
  let a = l
  for (const s of [0.5, -0.52, 0.5, -0.52]) {
    const n = a.length
    a = a.map((p, i) => {
      const q = a[(i + n - 1) % n],
        r = a[(i + 1) % n]
      return [p[0] + s * ((q[0] + r[0]) / 2 - p[0]), p[1] + s * ((q[1] + r[1]) / 2 - p[1])] as [number, number]
    })
  }
  return a
}
function thin(l: Loop, e: number): Loop {
  const keep = new Uint8Array(l.length)
  let far = 0,
    m = 0
  l.forEach((p, i) => {
    const q = Math.hypot(p[0] - l[0][0], p[1] - l[0][1])
    if (q > m) {
      m = q
      far = i
    }
  })
  const go = (a: number, b: number): void => {
    const todo: [number, number][] = [[a, b]]
    while (todo.length) {
      const [s, t] = todo.pop()!,
        p = l[s],
        q = l[t % l.length],
        dx = q[0] - p[0],
        dy = q[1] - p[1],
        n = Math.hypot(dx, dy) || 1
      let w = e,
        k = -1
      for (let i = s + 1; i < t; i++) {
        const z = Math.abs((l[i][0] - p[0]) * dy - (l[i][1] - p[1]) * dx) / n
        if (z > w) {
          w = z
          k = i
        }
      }
      keep[s] = 1
      keep[t % l.length] = 1
      if (k > 0) todo.push([s, k], [k, t])
    }
  }
  go(0, far)
  go(far, l.length)
  return l.filter((_, i) => keep[i])
}
const size = (l: Loop): number => {
    let a = 0
    for (let i = 0, j = l.length - 1; i < l.length; j = i++) a += (l[j][0] - l[i][0]) * (l[j][1] + l[i][1])
    return a / 2
  },
  holds = (l: Loop, x: number, y: number): boolean => {
    let c = false
    for (let i = 0, j = l.length - 1; i < l.length; j = i++)
      if (l[i][1] > y !== l[j][1] > y && x < ((l[j][0] - l[i][0]) * (y - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0])
        c = !c
    return c
  }
/** Corners of triangles, x y each: outlines that run round full ground, with the holes that lie in them. */
export function fill(all: Loop[]): number[] {
  const out = all
      .filter(l => size(l) > 0)
      .map(l => ({ l, a: size(l), holes: [] as Loop[] }))
      .sort((p, q) => p.a - q.a),
    o: number[] = []
  for (const h of all) if (size(h) < 0) out.find(q => q.a > -size(h) && holds(q.l, h[0][0], h[0][1]))?.holes.push(h)
  const V = (l: Loop): T.Vector2[] => l.map(p => new T.Vector2(p[0], p[1]))
  for (const q of out) {
    const s = V(q.l),
      hs = q.holes.map(V),
      pts = [...s, ...hs.flat()]
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(s, hs)) {
      const A = pts[a],
        B = pts[b],
        C = pts[c],
        up = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0,
        y = up ? B : C,
        z = up ? C : B
      o.push(A.x, A.y, y.x, y.y, z.x, z.y)
    }
  }
  return o
}
