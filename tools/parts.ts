/** What every moving part of a company looks like: mean colour, roughness, metal and glow over its area, and the area. Read from the builder's file and from the page's file, so that the two can be compared.
 *  node tools/parts.ts   writes city/parts.json from the builders' files (after tools/pack.ts); tests/parts.test.ts holds the page's files against it. */
import { numbered } from './pack.ts'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { MeshoptDecoder as D } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
const glb = (f: URL): any => {
  const b = readFileSync(f),
    n = b.readUInt32LE(12),
    j = numbered(JSON.parse(b.toString('utf8', 20, 20 + n))),
    o = 28 + n
  return {
    j,
    get: (i: number): any => {
      const a = j.accessors[i],
        v = j.bufferViews[a.bufferView],
        c = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 } as any)[a.type],
        s = ({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 } as any)[a.componentType],
        st = v.byteStride ?? c * s,
        at = o + (v.byteOffset ?? 0) + (a.byteOffset ?? 0),
        out = new Float64Array(a.count * c)
      for (let k = 0; k < a.count; k++)
        for (let e = 0; e < c; e++) {
          const p = at + k * st + e * s
          let x =
            a.componentType === 5126
              ? b.readFloatLE(p)
              : a.componentType === 5125
                ? b.readUInt32LE(p)
                : a.componentType === 5123
                  ? b.readUInt16LE(p)
                  : a.componentType === 5122
                    ? b.readInt16LE(p)
                    : a.componentType === 5121
                      ? b[p]
                      : b.readInt8(p)
          if (a.normalized) x /= ({ 5123: 65535, 5121: 255, 5122: 32767, 5120: 127 } as any)[a.componentType]
          out[k * c + e] = x
        }
      return { a: out, c, n: a.count }
    },
  }
}
type Sum = { w: number; v: number[] }
const add = (m: Map<string, Sum>, k: string, w: number, v: number[]): void => {
  const s = m.get(k) ?? { w: 0, v: [0, 0, 0, 0, 0, 0] }
  s.w += w
  v.forEach((x, i) => {
    if (i < 6) s.v[i] += x * w
  })
  m.set(k, s)
}
const area = (P: ArrayLike<number>, a: number, b: number, c: number): number => {
  const u = [0, 1, 2].map(i => P[b * 3 + i] - P[a * 3 + i]),
    v = [0, 1, 2].map(i => P[c * 3 + i] - P[a * 3 + i])
  return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
}
export type Look = Record<string, number[]>
const mean = (m: Map<string, Sum>): Look =>
  Object.fromEntries([...m].map(([k, s]) => [k, [...s.v.map(x => +(x / s.w).toFixed(3)), +s.w.toFixed(3)]]))
export function builder(src: URL): Look {
  const A = new Map<string, Sum>(),
    { j, get } = glb(src)
  const walk = (i: number, home: string): void => {
    const n = j.nodes[i],
      h = n.name?.startsWith('live_') ? n.name.replace(/\.\d+$/, '') : home
    if (h && n.mesh !== undefined)
      for (const p of j.meshes[n.mesh].primitives) {
        const P = get(p.attributes.POSITION),
          C = p.attributes.COLOR_0 !== undefined ? get(p.attributes.COLOR_0) : null,
          S = p.attributes._SURF !== undefined ? get(p.attributes._SURF) : null,
          I = get(p.indices).a,
          mat = j.materials?.[p.material] ?? {},
          b = mat.pbrMetallicRoughness ?? {},
          f = b.baseColorFactor ?? [1, 1, 1, 1],
          e = mat.emissiveFactor ?? [0, 0, 0],
          g = Math.max(...e) * (mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1),
          col = g > 0 ? [0, 1, 2].map(q => Math.max(f[q], e[q])) : f
        for (let k = 0; k < I.length; k += 3) {
          const w = area(P.a, I[k], I[k + 1], I[k + 2]),
            v = I[k]
          add(
            A,
            h,
            w,
            [0, 1, 2]
              .map(q => col[q] * (C ? C.a[v * C.c + q] : 1))
              .concat(
                S ? S.a[v * S.c] : (b.roughnessFactor ?? 1),
                S ? S.a[v * S.c + 1] : (b.metallicFactor ?? 1),
                S ? S.a[v * S.c + 2] * 4 : g,
              ),
          )
        }
      }
    for (const c of n.children ?? []) walk(c, h)
  }
  const kids = new Set(j.nodes.flatMap((n: any) => n.children ?? []))
  j.nodes.forEach((_: any, i: number) => {
    if (!kids.has(i)) walk(i, '')
  })
  return mean(A)
}
export async function page(file: URL): Promise<Look> {
  await D.ready
  const B = new Map<string, Sum>()
  const z = gunzipSync(readFileSync(file)),
    n = z.readUInt32LE(0),
    h = JSON.parse(z.toString('utf8', 4, 4 + n)),
    Z = z.subarray(4 + n)
  for (const p of h.parts) {
    const v = new Uint8Array(p.verts * 12),
      x = new Uint8Array(p.index * 4)
    D.decodeVertexBuffer(v, p.verts, 12, Z.subarray(p.v[0], p.v[0] + p.v[1]))
    D.decodeIndexBuffer(x, p.index, 4, Z.subarray(p.i[0], p.i[0] + p.i[1]))
    const I = new Uint32Array(x.buffer),
      d = new DataView(v.buffer),
      P = new Float64Array(p.verts * 3)
    for (let i = 0; i < p.verts; i++)
      for (let a = 0; a < 3; a++) P[i * 3 + a] = d.getUint16(i * 12 + a * 2, true) * h.grid
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k],
        name = p.name || h.lone?.[h.foot[v[a * 12 + 7]]?.[2]]?.replace(/\.\d+$/, '') || h.moves?.[v[a * 12 + 7]]?.name
      if (name?.startsWith('live_'))
        add(B, name, area(P, I[k], I[k + 1], I[k + 2]), h.colours[v[a * 12 + 6]].slice(0, 6))
    }
  }
  return mean(B)
}
export const LEVELS = ['near', 'middle', 'far', 'tiny'] as const
if (import.meta.filename === process.argv[1]) {
  const root = new URL('..', import.meta.url),
    M = JSON.parse(readFileSync(new URL('city/models.json', root), 'utf8')).buildings as Record<
      string,
      { from: string }
    >,
    out: Record<string, Record<string, Look>> = {}
  for (const [id, m] of Object.entries(M))
    for (const l of LEVELS) {
      const f = new URL(`${m.from}_${l}.glb`, root)
      if (existsSync(f)) (out[id] ??= {})[l] = builder(f)
    }
  writeFileSync(new URL('city/parts.json', root), JSON.stringify(out) + '\n')
  console.log(
    Object.entries(out)
      .map(([k, v]) => `${k} ${Object.keys(v.near ?? {}).length}`)
      .join(', '),
  )
}
