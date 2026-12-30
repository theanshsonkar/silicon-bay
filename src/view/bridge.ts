import * as T from 'three'
import { deckHalf, type Net } from '../sim/net.ts'
import { lineAt, project } from '../sim/geom.ts'
/** Raised roads as they are drawn. The driving surface is exactly the line the wheels run on (Net.height); road and walkways lie side by side, nothing lies on top of anything. */
export interface Span {
  road: number
  /** metres of the road where the ground ends and the deck begins */ from: number
  to: number
}
/** The deck begins where the road is free of the corner of the junction and still on the ground. */
export function spans(net: Net): Span[] {
  return net.roads.flatMap((r, i) => {
    const l = r.line
    if (!l.z.some(z => z > 0.02)) return []
    let a = 0,
      b = l.len
    for (let k = 0; k < l.n && l.z[k] < 0.003; k++) a = k * l.step
    for (let k = l.n - 1; k >= 0 && l.z[k] < 0.003; k--) b = k * l.step
    if (r.def.deck) {
      let u = 1e9,
        v = -1e9
      for (const p of r.def.deck) {
        const s = project(l, p[0], p[1])[0]
        u = Math.min(u, s)
        v = Math.max(v, s)
      }
      a = u
      b = v
    } else {
      a = Math.max(0, a - 0.6)
      b = Math.min(l.len, b + 0.6)
    }
    return [{ road: i, from: a, to: b }]
  })
}
export function bridge(
  net: Net,
  q: Span,
): { road: T.BufferGeometry; walk: T.BufferGeometry[]; rail: T.BufferGeometry[]; slab: T.BufferGeometry[] } {
  const r = net.roads[q.road],
    w = r.def.width / 2,
    l = r.line,
    n = Math.ceil((q.to - q.from) / 0.5),
    S = Array.from({ length: n + 1 }, (_, i) => q.from + ((q.to - q.from) * i) / n),
    R = S.map(s => deckHalf(r, s, 1)),
    L = S.map(s => deckHalf(r, s, -1)),
    wide = !!r.def.deck
  /** a band along the bridge between two sideways places with two heights over the road */
  const band = (
    a: (i: number) => number,
    b: (i: number) => number,
    za: number,
    zb: number,
    cut = 0,
  ): T.BufferGeometry => {
    const p: number[] = [],
      at = (i: number, o: number, z: number): [number, number, number] => {
        const k = lineAt(l, S[i])
        return [k[0] + Math.sin(k[3]) * o, k[1] - Math.cos(k[3]) * o, k[2] + z]
      }
    for (let i = 0; i < n; i++)
      if (S[i] >= q.from + cut && S[i + 1] <= q.to - cut)
        p.push(
          ...at(i, b(i), zb),
          ...at(i + 1, b(i + 1), zb),
          ...at(i + 1, a(i + 1), za),
          ...at(i, b(i), zb),
          ...at(i + 1, a(i + 1), za),
          ...at(i, a(i), za),
        )
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.computeVertexNormals()
    return g
  }
  const rail = [1, -1].flatMap(k => {
      const e = (i: number): number => k * ((k > 0 ? R : L)[i] - 0.12),
        a = (i: number): number => e(i) - 0.07,
        b = (i: number): number => e(i) + 0.07
      return [band(a, b, 1, 1, 0.5), band(e, e, 0.86, 1, 0.5), band(e, e, 0.45, 0.55, 0.5)]
    }),
    side = [1, -1].map(k => {
      const e = (i: number): number => k * (k > 0 ? R : L)[i]
      return band(e, e, -0.55, 0, 3)
    })
  return {
    road: wide
      ? band(
          i => -L[i],
          i => R[i],
          0,
          0,
        )
      : band(
          () => -w,
          () => w,
          0,
          0,
        ),
    walk: wide
      ? []
      : [
          band(
            i => -L[i],
            () => -w,
            0,
            0,
          ),
          band(
            () => w,
            i => R[i],
            0,
            0,
          ),
        ],
    rail,
    slab: [
      ...side,
      band(
        i => -L[i],
        i => R[i],
        -0.55,
        -0.55,
        3,
      ),
    ],
  }
}
