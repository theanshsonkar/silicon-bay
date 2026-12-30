/** Measures the free view along the whole way of the camera at every stop, against the shapes that really stand in the baked city: how much of the picture something nearer than 6 m takes, and how much of the company's name is covered.
 *  node tools/free-view.ts          table of all stops */
import { readFileSync } from 'node:fs'
import { along3, fov3 } from '../src/cam/keys.ts'
import type { VisitDef, VisitKey } from '../src/sim/mapformat.ts'
import { Baked, axes } from './baked.ts'
export const NAMES = JSON.parse(readFileSync(new URL('../city/names.json', import.meta.url), 'utf8')) as Record<
    string,
    number[][]
  >,
  NEAR = 6,
  WIDE = 1470 / 873,
  TALL = 9 / 16
export interface Look {
  t: number
  id: string
  /** share of the picture taken by things nearer than NEAR */ near: number
  what: string
  /** share of the name's points that are in the picture, and share of those that are covered */ inside: number
  hidden: number
  by: string
  /** share of the name's width behind a lamp, a sign or a tree */ post: number
  /** share of the picture taken by trees, lamps, signs and people nearer than 22 m */ big: number
  /** share of the name's points that lie under the card, or closer than 4 % to the edge of the picture */ card: number
}
export const tanOf = (f: number, A: number): number => {
  const t = Math.tan(f / 2)
  return A >= 1 ? Math.max(t, (t * 16) / 9 / A) : Math.max(t * 0.8, (t * 0.5625) / A)
}
const most = (m: Map<string, number>): string => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '',
  put = (m: Map<string, number>, k: string): void => {
    m.set(k, (m.get(k) ?? 0) + 1)
  }
/** one place: eye, what it looks at, tangent of half the height of the picture */
export function look(
  B: Baked,
  e: ArrayLike<number>,
  l: ArrayLike<number>,
  tan: number,
  A: number,
  id: string,
  rows = 6,
  posts = true,
): Omit<Look, 't' | 'id'> {
  const [f, r, u] = axes(e, l),
    near = new Map<string, number>(),
    by = new Map<string, number>(),
    cols = Math.max(4, Math.round(rows * A))
  let n = 0,
    large = 0,
    close = 0,
    inside = 0,
    hidden = 0,
    card = 0
  for (let i = -cols; i <= cols; i++)
    for (let j = -rows; j <= rows; j++) {
      n++
      const a = (i / (cols + 0.5)) * tan * A,
        b = (j / (rows + 0.5)) * tan,
        x = f[0] + r[0] * a + u[0] * b,
        y = f[1] + r[1] * a + u[1] * b,
        z = f[2] + r[2] * a + u[2] * b,
        m = Math.hypot(x, y, z),
        h = B.ray(e[0], e[1], e[2], x / m, y / m, z / m, (posts ? 22 : NEAR) * m)
      if (h && h.z > 0.3 && h.t < NEAR * m) {
        close++
        put(near, h.what)
      }
      if (h && h.z > 0.3 && !/^(plot|building):|streets|ground/.test(h.what)) large++
    }
  const N = NAMES[id] ?? []
  for (const p of N) {
    const x = p[0] - e[0],
      y = p[1] - e[1],
      z = p[2] - e[2],
      d = x * f[0] + y * f[1] + z * f[2]
    if (d < 1 || Math.abs(x * r[0] + y * r[1]) > d * tan * A || Math.abs(x * u[0] + y * u[1] + z * u[2]) > d * tan)
      continue
    inside++
    const px = (x * r[0] + y * r[1]) / d / tan / A,
      py = (x * u[0] + y * u[1] + z * u[2]) / d / tan
    if (Math.abs(px) > 0.92 || Math.abs(py) > 0.92 || (A > 1 ? px > 0.36 && py < -0.14 : py < -0.5)) card++
    const m = Math.hypot(x, y, z),
      h = B.ray(e[0], e[1], e[2], x / m, y / m, z / m, m - 1.2)
    if (h && h.what !== 'plot:' + id) {
      hidden++
      put(by, h.what)
    }
  }
  // a lamp post is too thin for that: a close row of looks across the whole name finds it
  let post = 0
  if (posts && N.length) {
    let x0 = 9,
      x1 = -9,
      ys = 0,
      D = 0,
      k = 0
    for (const p of N) {
      const x = p[0] - e[0],
        y = p[1] - e[1],
        z = p[2] - e[2],
        d = x * f[0] + y * f[1] + z * f[2]
      if (d < 1) continue
      k++
      const a = (x * r[0] + y * r[1]) / d
      x0 = Math.min(x0, a)
      x1 = Math.max(x1, a)
      ys += (x * u[0] + y * u[1] + z * u[2]) / d
      D += d
    }
    if (k) {
      D /= k
      const lim = tan * A
      x0 = Math.max(-lim, x0)
      x1 = Math.min(lim, x1)
      for (let i = 0; i <= 260; i++) {
        const a = x0 + ((x1 - x0) * i) / 260,
          b = ys / k,
          x = f[0] + r[0] * a + u[0] * b,
          y = f[1] + r[1] * a + u[1] * b,
          z = f[2] + r[2] * a + u[2] * b,
          m = Math.hypot(x, y, z),
          h = B.ray(e[0], e[1], e[2], x / m, y / m, z / m, D * m - 1.2)
        if (h && /lamp|sign|tree/.test(h.what)) {
          post++
          put(by, h.what)
        }
      }
    }
  }
  return {
    post: post / 261,
    big: large / n,
    near: close / n,
    what: most(near),
    inside: N.length ? inside / N.length : 1,
    hidden: inside ? hidden / inside : 0,
    card: inside ? card / inside : 0,
    by: most(by),
  }
}
export function along(B: Baked, v: VisitDef, K: VisitKey[], A: number, step = 0.25, rows = 6, posts = false): Look[] {
  const out: Look[] = [],
    e = [0, 0, 0],
    l = [0, 0, 0],
    end = K[K.length - 1].t
  for (let t = 0; t <= end + 1e-6; t += step) {
    const k = along3(K, t, e, l)
    e[2] = Math.max(0.6, e[2])
    let id = v.show[0].id
    for (const s of v.show) if (s.t <= t) id = s.id
    out.push({
      t,
      id,
      ...look(
        B,
        e,
        l,
        tanOf(fov3(K, k, t, 2 * Math.atan(A < 1 ? 0.7333 : 0.4219)), A),
        A,
        id,
        rows,
        posts || t === 0 || t > end - step,
      ),
    })
  }
  return out
}
/** The picture at the end of a company's moment: where the name lies (left, right, low, high, -1 to 1), where the middle of the building is, and how much of the picture foreign buildings take that stand nearer than its middle. */
export function ending(
  B: Baked,
  v: VisitDef,
  i: number,
  K: VisitKey[],
  A: number,
  mid: number[],
): { name: number[]; middle: number; foreign: number; by: string } {
  const id = v.show[i].id,
    t = (v.show[i + 1]?.t ?? v.seconds) - 0.5,
    e = [0, 0, 0],
    l = [0, 0, 0],
    j = along3(K, t, e, l),
    tan = tanOf(fov3(K, j, t, 2 * Math.atan(A < 1 ? 0.7333 : 0.4219)), A),
    [f, r, u] = axes(e, l),
    at = (p: number[]): number[] => {
      const x = p[0] - e[0],
        y = p[1] - e[1],
        z = p[2] - e[2],
        d = x * f[0] + y * f[1] + z * f[2]
      return [(x * r[0] + y * r[1]) / d / tan / A, (x * u[0] + y * u[1] + z * u[2]) / d / tan, d]
    }
  const m = at(mid),
    N = (NAMES[id] ?? []).map(at),
    by = new Map<string, number>()
  let n = 0,
    c = 0
  for (let a = -20; a <= 20; a++)
    for (let o = -12; o <= 12; o++) {
      n++
      const X = (a / 20.5) * tan * A,
        Y = (o / 12.5) * tan,
        x = f[0] + r[0] * X + u[0] * Y,
        y = f[1] + r[1] * X + u[1] * Y,
        z = f[2] + r[2] * X + u[2] * Y,
        w = Math.hypot(x, y, z),
        h = B.ray(e[0], e[1], e[2], x / w, y / w, z / w, 300)
      if (h && h.what !== 'plot:' + id && /^(plot|building):/.test(h.what) && h.t < m[2]) {
        c++
        put(by, h.what)
      }
    }
  return {
    name: [
      Math.min(...N.map(p => p[0])),
      Math.max(...N.map(p => p[0])),
      Math.min(...N.map(p => p[1])),
      Math.max(...N.map(p => p[1])),
    ],
    middle: m[0],
    foreign: c / n,
    by: most(by),
  }
}
if (import.meta.filename === process.argv[1]) {
  const V = JSON.parse(readFileSync(new URL('../city/visits.json', import.meta.url), 'utf8')).visits as VisitDef[],
    B = await Baked.read(new URL('../city/blocks/', import.meta.url)),
    p = (v: number): string => `${Math.round(v * 100)}%`.padStart(4)
  for (const v of V)
    for (const [k, A] of [
      ['wide', WIDE],
      ['tall', TALL],
    ] as const) {
      const L = along(B, v, v[k], A, v.to ? 1 : 0.1)
      console.log(`${v.at.padEnd(13)} ${k}`)
      for (const s of v.to ? [{ id: '' }] : v.show) {
        const Q = L.filter(q => v.to || q.id === s.id),
          a = Q[0],
          z = Q[Q.length - 1],
          w = Q.reduce((a, b) => (b.near > a.near ? b : a)),
          h = Q.reduce((a, b) => (b.hidden > a.hidden ? b : a))
        console.log(
          `   ${s.id.padEnd(13)} nearest thing takes ${p(w.near)} at ${w.t.toFixed(1)} s ${w.what.padEnd(16)} name covered: start ${p(a.hidden)} post ${p(a.post)} (${p(a.inside)} in the picture, ${p(a.card)} at the edge or under the card) ${a.by}, trees at the start ${p(a.big)}, end ${p(z.hidden)} post ${p(z.post)} (${p(z.inside)}) ${z.by}, most ${p(h.hidden)} at ${h.t.toFixed(1)} s ${h.by}`,
        )
      }
    }
}
