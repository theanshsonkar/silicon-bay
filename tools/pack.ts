/** Real models (glb) -> small files the page unpacks: one stream of 12 bytes per vertex and one of triangles, packed by meshopt.
 *  node tools/pack.ts            all models that are listed in city/models.json
 *  A vertex: x y z in steps of `grid` metres (z up), colour number, group number; normal, light (127 = full, free for baked light).
 *  Colours (with roughness, metal, glow) and groups (order, height of the foot) are short tables in the head of the file. */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
await MeshoptEncoder.ready
await MeshoptSimplifier.ready
type V = number[]
interface Part {
  name: string
  kind: string
  pos: number[]
  nor: number[]
  pal: number[]
  grow: number[]
  index: number[]
  at: V
  uv?: number[]
}
const CT: Record<number, [any, number]> = {
    5120: [Int8Array, 127],
    5121: [Uint8Array, 255],
    5122: [Int16Array, 32767],
    5123: [Uint16Array, 65535],
    5125: [Uint32Array, 1],
    5126: [Float32Array, 1],
  },
  NC: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
/** Several moving parts with one name (live_cloud twice, or live_cloud and live_cloud.001) are numbered in the order of the file, live_cloud_1 and live_cloud_2, else they would all stand at the place of the first. A number that is taken already stops everything. */
export function numbered(j: any): any {
  const many = new Map<string, any[]>(),
    bare = (n: any): string => n.name.replace(/\.\d+$/, ''),
    live = j.nodes.filter((n: any) => n.name?.startsWith('live_'))
  for (const n of live) many.set(bare(n), [...(many.get(bare(n)) ?? []), n])
  for (const [k, l] of many)
    if (l.length > 1)
      l.forEach((n, i) => {
        n.name = `${k}_${i + 1}`
      })
  const all = live.map(bare),
    twice = all.filter((n: string, i: number) => all.indexOf(n) !== i)
  if (twice.length) throw Error(`two moving parts with one name: ${[...new Set(twice)].join(', ')}`)
  return j
}
export function readGlb(file: string): {
  json: any
  get: (i: number) => { a: ArrayLike<number>; n: number; c: number }
} {
  const b = readFileSync(file),
    n = b.readUInt32LE(12),
    json = numbered(JSON.parse(b.subarray(20, 20 + n).toString())),
    B = b.subarray(28 + n)
  return {
    json,
    get: i => {
      const a = json.accessors[i],
        v = json.bufferViews[a.bufferView],
        [K, m] = CT[a.componentType],
        c = NC[a.type],
        st = v.byteStride ?? K.BYTES_PER_ELEMENT * c,
        o0 = (v.byteOffset ?? 0) + (a.byteOffset ?? 0),
        out = new Float64Array(a.count * c),
        one = K.BYTES_PER_ELEMENT
      for (let i = 0; i < a.count; i++) {
        const raw = new K(new Uint8Array(B.subarray(o0 + i * st, o0 + i * st + one * c)).buffer)
        for (let k = 0; k < c; k++) out[i * c + k] = a.normalized ? Math.max(-1, raw[k] / m) : raw[k]
      }
      return { a: out, n: a.count, c }
    },
  }
}
const mul = (a: V, b: V): V => {
    const o: V = Array(16).fill(0)
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
    return o
  },
  ID: V = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const local = (n: any): V => {
  if (n.matrix) return n.matrix
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1],
    s = n.scale ?? [1, 1, 1],
    t = n.translation ?? [0, 0, 0]
  return [
    (1 - 2 * (y * y + z * z)) * s[0],
    2 * (x * y + z * w) * s[0],
    2 * (x * z - y * w) * s[0],
    0,
    2 * (x * y - z * w) * s[1],
    (1 - 2 * (x * x + z * z)) * s[1],
    2 * (y * z + x * w) * s[1],
    0,
    2 * (x * z + y * w) * s[2],
    2 * (y * z - x * w) * s[2],
    (1 - 2 * (x * x + y * y)) * s[2],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ]
}
/** glTF (y up) -> city (z up): x, -z, y; on both sides, so that parts keep their own zero point */
const up = (m: V): V =>
  mul(mul([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1], m), [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1])
/** number behind the colour of the gaps between the sheets of the cab, where lamps have 1 to 4 */ const SEAM = 9
/** Points of the narrow black strips (narrower than 2.4 cm) that lie in the gaps between the sheets; the wide black parts below stay as they are. */
function gaps(
  P: { a: ArrayLike<number>; n: number },
  C: { a: ArrayLike<number>; c: number },
  I: { a: ArrayLike<number>; n: number },
): Set<number> {
  const up = new Map<string, string>(),
    key = (i: number): string => [0, 1, 2].map(a => Math.round(P.a[i * 3 + a] * 1000)).join(),
    top = (k: string): string => {
      let q = up.get(k) ?? k
      while ((up.get(q) ?? q) !== q) q = up.get(q)!
      up.set(k, q)
      return q
    },
    dark = (i: number): boolean => {
      const v = C.a[i * C.c]
      return v > 0.005 && v < 0.0067
    },
    sum = new Map<string, [number, number]>(),
    out = new Set<number>()
  for (let k = 0; k < I.n; k += 3)
    if (dark(I.a[k])) {
      up.set(top(key(I.a[k])), top(key(I.a[k + 1])))
      up.set(top(key(I.a[k + 1])), top(key(I.a[k + 2])))
    }
  const each = (f: (home: string, area: number, long: number, k: number) => void): void => {
    for (let k = 0; k < I.n; k += 3)
      if (dark(I.a[k])) {
        const [a, b, c] = [0, 1, 2].map(q => I.a[k + q] * 3),
          e = (i: number, j: number): number[] => [0, 1, 2].map(q => P.a[j + q] - P.a[i + q]),
          u = e(a, b),
          v = e(a, c),
          w = e(b, c)
        f(
          top(key(I.a[k])),
          Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]),
          Math.max(Math.hypot(...u), Math.hypot(...v), Math.hypot(...w)),
          k,
        )
      }
  }
  each((h, area, long) => {
    const s = sum.get(h) ?? [0, 0]
    s[0] += area
    s[1] += long
    sum.set(h, s)
  })
  each((h, _a, _l, k) => {
    const s = sum.get(h)!
    if (s[0] / s[1] < 0.024) for (let q = 0; q < 3; q++) out.add(I.a[k + q])
  })
  return out
}
class Table {
  list: V[] = []
  private at = new Map<string, number>()
  of(v: V): number {
    const k = v.join(),
      i = this.at.get(k)
    if (i !== undefined) return i
    this.at.set(k, this.list.length)
    this.list.push(v)
    return this.list.length - 1
  }
}
export interface Kind {
  /** parts that stay apart (their own zero point): test on the name */ keep: (name: string) => boolean
  /** group a node of the still part belongs to: glass and such */ kind?: (node: string, material: string) => string
  /** all parts in one drawing: the group number then says which part a point belongs to */ single?: boolean
  /** greatest mistake in metres when points are left out that nobody would miss at the distance of this level */ slack?: number
  /** nothing below the ground */ floor?: boolean
  /** only what moves: everything that stands comes from the baked city */ live?: boolean
  /** and of that only these; the others stand still in the baked city */ only?: string[]
  /** a car of an older shape inside moving parts gives way to this one: name of the part, whether something else belongs to it (kept by colour), and where the car stands in it (glTF, y up) */ swap?: {
    file: string
    parts: Record<string, { stays?: (colour: V) => boolean; at?: V }>
  }
  /** files of finer levels: a moving part that this level's file lacks comes from the first of them that has it, so that nothing is ever missing */ rest?: string[]
}
export function pack(
  src: string,
  out: string,
  grid: number,
  K: Kind,
): { bytes: number; gzip: number; tris: number; verts: number; parts: number } {
  const lone: string[] = []
  /** names of the moving parts in one drawing: each keeps its own light */ let { json: j, get } = readGlb(src),
    only = K.only
  const colours = new Table(),
    groups = new Table(),
    parts = new Map<string, Part>(),
    world: V[] = []
  let info: any = {},
    empties: Record<string, V> = {}
  const moves: { name: string; at: V }[] = [{ name: '', at: ID }]
  const liveOf = (i: number): string => {
    for (let k = i; k >= 0; k = j.nodes.findIndex((n: any) => n.children?.includes(k)))
      if (j.nodes[k].name?.startsWith('live_')) return j.nodes[k].name
    return ''
  }
  /** the visitor's cab with dark panes in place of the inside: nobody looks into a car on a lift */
  const car = (file: string, q: Part, at: V, grow: number): void => {
    const { json: c, get } = readGlb(file),
      kids = new Set(c.nodes.flatMap((n: any) => n.children ?? [])),
      go = (i: number, m: V): void => {
        const n = c.nodes[i],
          w = mul(m, local(n))
        if (n.mesh !== undefined && !/ambient|seat|console|dash|interior|screen|eye/.test(n.name))
          for (const p of c.meshes[n.mesh].primitives) {
            const mat = c.materials[p.material],
              b = mat.pbrMetallicRoughness,
              f = b.baseColorFactor ?? [1, 1, 1],
              lamp = /cab_light_(tail|turn)/.test(mat.name),
              glow = /lightF/.test(mat.name) ? 1.5 : lamp ? 0.5 : 0,
              W = up(w),
              P = get(p.attributes.POSITION),
              N = get(p.attributes.NORMAL),
              C = p.attributes.COLOR_0 !== undefined ? get(p.attributes.COLOR_0) : null,
              I = get(p.indices),
              base = q.pos.length / 3
            for (let k = 0; k < P.n; k++) {
              const [x, y, z] = [P.a[k * 3], -P.a[k * 3 + 2], P.a[k * 3 + 1]],
                [a, d, e] = [N.a[k * 3], -N.a[k * 3 + 2], N.a[k * 3 + 1]]
              q.pos.push(...[0, 1, 2].map(r => W[r] * x + W[4 + r] * y + W[8 + r] * z + W[12 + r]))
              const v = [0, 1, 2].map(r => W[r] * a + W[4 + r] * d + W[8 + r] * e),
                l = Math.hypot(...v) || 1
              q.nor.push(...v.map(x => x / l))
              q.pal.push(
                colours.of([
                  ...[0, 1, 2].map(i => r(f[i] * (C ? C.a[k * C.c + i] : 1), 4)),
                  r(b.roughnessFactor ?? 1, 2),
                  r(b.metallicFactor ?? 1, 2),
                  glow,
                ]),
              )
              q.grow.push(grow)
            }
            const turned =
              W[0] * (W[5] * W[10] - W[9] * W[6]) -
                W[4] * (W[1] * W[10] - W[9] * W[2]) +
                W[8] * (W[1] * W[6] - W[5] * W[2]) <
              0
            for (let k = 0; k < I.n; k += 3)
              q.index.push(base + I.a[k], base + I.a[k + (turned ? 2 : 1)], base + I.a[k + (turned ? 1 : 2)])
          }
        for (const k of n.children ?? []) go(k, w)
      }
    c.nodes.forEach((_: any, i: number) => {
      if (!kids.has(i)) go(i, at)
    })
  }
  const walk = (i: number, m: V, home: string | null, homeM: V, moves_ = false): void => {
    const n = j.nodes[i],
      w = mul(m, local(n))
    world[i] = w
    if (n.extras) info = { ...info, ...n.extras }
    const own = K.keep(n.name) ? n.name.replace(/\.\d+$/, '') : null,
      h = own ?? home,
      hm = own ? w : homeM
    if (n.mesh === undefined && !n.children) empties[n.name] = [up(w)[12], up(w)[13], up(w)[14]]
    const alive = moves_ || (n.name.startsWith('live_') && (!only || only.some(o => n.name.startsWith(o))))
    if (n.mesh !== undefined && (!K.live || alive))
      for (const p of j.meshes[n.mesh].primitives) {
        const mat = j.materials?.[p.material] ?? {},
          kind = K.kind?.(n.name, mat.name ?? '') ?? '',
          one = K.single && kind !== 'screen',
          key = `${one ? '' : (h ?? '')}|${kind}`,
          q: Part = parts.get(key) ?? {
            name: one ? '' : (h ?? ''),
            kind,
            pos: [],
            nor: [],
            pal: [],
            grow: [],
            index: [],
            at: one ? ID : up(hm),
          }
        parts.set(key, q)
        let mover = 0,
          part = -1
        if (K.live && !h) {
          const own = n.name.startsWith('live_') ? n.name : liveOf(i)
          part = lone.indexOf(own)
          if (part < 0) part = lone.push(own) - 1
        }
        if (one && h) {
          mover = moves.findIndex(m => m.name === h)
          if (mover < 0) mover = moves.push({ name: h, at: up(hm).map(x => r(x, 5)) }) - 1
        }
        const relY = h && h !== own ? mul(inverse(hm), w) : h ? ID : w,
          rel = up(relY),
          SW = K.swap?.parts[h ?? own ?? (K.live ? liveOf(i) : '')],
          P = get(p.attributes.POSITION),
          N = get(p.attributes.NORMAL),
          C = p.attributes.COLOR_0 !== undefined ? get(p.attributes.COLOR_0) : null,
          S = p.attributes._SURF !== undefined ? get(p.attributes._SURF) : null,
          G = p.attributes._GROW !== undefined ? get(p.attributes._GROW) : null,
          X =
            p.attributes.TEXCOORD_0 !== undefined && (kind === 'screen' || h === 'live_screen')
              ? get(p.attributes.TEXCOORD_0)
              : null,
          Z = kind === 'cells' && p.attributes._CELL !== undefined ? get(p.attributes._CELL) : null,
          I = get(p.indices),
          base = q.pos.length / 3
        const pbr = mat.pbrMetallicRoughness ?? {},
          f = pbr.baseColorFactor ?? [1, 1, 1, 1],
          e = mat.emissiveFactor ?? [0, 0, 0],
          glow = Math.max(...e) * (mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1),
          /* lights of the cab that the page switches: brake, tail, turning left, turning right */ lamp = K.single
            ? ['brake', 'tail', 'turn_L', 'turn_R'].findIndex(l => mat.name?.startsWith('cab_light_' + l)) + 1
            : 0
        const gap = K.single && !lamp && C ? gaps(P, C, I) : null
        for (let k = 0; k < P.n; k++) {
          const x = P.a[k * 3],
            y = -P.a[k * 3 + 2],
            z = P.a[k * 3 + 1],
            a = N.a[k * 3],
            b = -N.a[k * 3 + 2],
            c = N.a[k * 3 + 1]
          q.pos.push(
            rel[0] * x + rel[4] * y + rel[8] * z + rel[12],
            rel[1] * x + rel[5] * y + rel[9] * z + rel[13],
            K.floor && !h
              ? Math.max(0, rel[2] * x + rel[6] * y + rel[10] * z + rel[14])
              : rel[2] * x + rel[6] * y + rel[10] * z + rel[14],
          )
          const u = rel[0] * a + rel[4] * b + rel[8] * c,
            v = rel[1] * a + rel[5] * b + rel[9] * c,
            w2 = rel[2] * a + rel[6] * b + rel[10] * c,
            l = Math.hypot(u, v, w2) || 1
          q.nor.push(u / l, v / l, w2 / l)
          const col = glow > 0 ? [Math.max(f[0], e[0]), Math.max(f[1], e[1]), Math.max(f[2], e[2])] : [f[0], f[1], f[2]]
          q.pal.push(
            colours.of([
              ...col.map((t, i) => r(t * (C ? C.a[k * C.c + i] : 1), 4)),
              r(S ? S.a[k * S.c] : (pbr.roughnessFactor ?? 1), 2),
              r(S ? S.a[k * S.c + 1] : (pbr.metallicFactor ?? 1), 2),
              r(S ? S.a[k * S.c + 2] * 4 : glow, 2),
              ...(f[3] < 1 ? [r(f[3], 2)] : lamp ? [r(glow, 2), lamp] : gap?.has(k) ? [0, SEAM] : []),
            ]),
          )
          q.grow.push(
            K.single
              ? mover
              : G || part >= 0
                ? groups.of([G ? r(G.a[k * 2], 2) : 0, G ? r(G.a[k * 2 + 1], 2) : 0, ...(part >= 0 ? [part] : [])])
                : 0,
          )
          if (X) (q.uv ??= []).push(X.a[k * 2], X.a[k * 2 + 1])
          if (Z)
            (q.uv ??= []).push(
              ...(/roof/.test(h ?? '')
                ? [(Z.a[k * Z.c] * 4 + 2.5) / 52, ((Z.a[k * Z.c + 1] % 7) + 0.5) / 7]
                : [(Z.a[k * Z.c] + 0.5) / 52, (Z.a[k * Z.c + 1] + 0.5) / 7]),
            )
        }
        // a wheel cover whose faces look to the middle of the car is inside out in the file: turned round here
        if (!SW) for (let k = 0; k < I.n; k++) q.index.push(base + I.a[k])
        else {
          for (let k = 0; k < I.n; k += 3)
            if (
              SW.stays &&
              C &&
              [0, 1, 2].every(a => {
                const o = I.a[k + a] * C.c
                return SW.stays!([C.a[o], C.a[o + 1], C.a[o + 2]])
              })
            )
              for (let a = 0; a < 3; a++) q.index.push(base + I.a[k + a])
          car(K.swap!.file, q, mul(relY, SW.at ?? ID), q.grow[base])
        }
      }
    for (const c of n.children ?? []) walk(c, w, h, hm, alive)
  }
  const nodes = (): void => {
    const kids = new Set(j.nodes.flatMap((n: any) => n.children ?? []))
    j.nodes.forEach((_: any, i: number) => {
      if (!kids.has(i)) walk(i, ID, null, ID)
    })
  }
  nodes()
  if (K.live) {
    const names = (): string[] =>
        j.nodes
          .filter(
            (n: any, i: number) =>
              n.name.startsWith('live_') &&
              (!only || only.some(o => n.name.startsWith(o))) &&
              (n.mesh !== undefined ||
                j.nodes.some((q: any, k: number) => q.mesh !== undefined && liveOf(k) === j.nodes[i].name)),
          )
          .map((n: any) => n.name),
      got = new Set(names()),
      was = info
    for (const f of K.rest ?? []) {
      ;({ json: j, get } = readGlb(f))
      only = K.only
      const lost = names().filter(n => !got.has(n))
      if (!lost.length) continue
      only = lost
      nodes()
      for (const n of lost) got.add(n)
    }
    info = was
  }
  // many small parts with a foot of their own (a wall of squares): feet are rounded as little as the table allows
  if (!K.single)
    for (let step = 0.1; groups.list.length > 256; step *= 1.6) {
      const t = new Table(),
        to = groups.list.map(g => t.of([g[0], r(Math.round(g[1] / step) * step, 2), ...g.slice(2)]))
      for (const q of parts.values()) q.grow = q.grow.map(k => to[k])
      groups.list = t.list
    }
  /* the middle of the foot of every moving part that shares a drawing with others: from there it comes up in the opening */ const loneAt =
    lone.map((_, i) => {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9]
      for (const q of parts.values())
        for (let k = 0; k < q.grow.length; k++)
          if (groups.list[q.grow[k]]?.[2] === i)
            for (let a = 0; a < 3; a++) {
              const v = q.pos[k * 3 + a]
              lo[a] = Math.min(lo[a], v)
              if (a < 2) hi[a] = Math.max(hi[a], v)
            }
      return lo[0] > 1e8 ? [0, 0, 0] : [r((lo[0] + hi[0]) / 2, 2), r((lo[1] + hi[1]) / 2, 2), r(lo[2], 2)]
    })
  if (colours.list.length > 256 || groups.list.length > 256)
    throw Error(`${src}: ${colours.list.length} colours, ${groups.list.length} groups; at most 256 each`)
  const blobs: Uint8Array[] = [],
    head: any[] = []
  let at = 0,
    tris = 0,
    verts = 0
  const add = (b: Uint8Array): [number, number] => {
    const o = at
    blobs.push(b)
    at += b.length
    const pad = (4 - (at % 4)) % 4
    if (pad) {
      blobs.push(new Uint8Array(pad))
      at += pad
    }
    return [o, b.length]
  }
  for (const q of parts.values()) {
    const min = [1e9, 1e9, 1e9],
      max = [-1e9, -1e9, -1e9]
    for (let i = 0; i < q.pos.length; i++) {
      min[i % 3] = Math.min(min[i % 3], q.pos[i])
      max[i % 3] = Math.max(max[i % 3], q.pos[i])
    }
    const o = min.map(v => Math.round(v / grid)),
      n = q.pos.length / 3,
      seen = new Map<string, number>(),
      map = new Uint32Array(n),
      rows: number[][] = []
    for (let k = 0; k < n; k++) {
      const row = [
          Math.round(q.pos[k * 3] / grid) - o[0],
          Math.round(q.pos[k * 3 + 1] / grid) - o[1],
          Math.round(q.pos[k * 3 + 2] / grid) - o[2],
          q.pal[k],
          q.grow[k],
          ...[0, 1, 2].map(i => Math.round(q.nor[k * 3 + i] * 31) * 4),
          ...(q.uv ? [q.uv[k * 2], q.uv[k * 2 + 1]] : []),
        ],
        key = row.join()
      let i = seen.get(key)
      if (i === undefined) {
        i = rows.length
        seen.set(key, i)
        rows.push(row)
      }
      map[k] = i
    }
    if (Math.max(...max.map((v, i) => v / grid - o[i])) > 65000) throw Error(`${src}: too big for the grid`)
    const idx: number[] = []
    for (let k = 0; k < q.index.length; k += 3) {
      const a = map[q.index[k]],
        b = map[q.index[k + 1]],
        c = map[q.index[k + 2]]
      if (a !== b && b !== c && a !== c) idx.push(a, b, c)
    }
    if (!idx.length) continue
    let ix = Uint32Array.from(idx)
    if (
      K.slack &&
      q.kind !== 'screen' &&
      q.kind !== 'cells' &&
      !(q.name === 'live_film' && K.slack > 0.05) /* a picture of thin layers */
    ) {
      // fewer triangles where the shape does not need them: colours, parts and normals keep their borders
      const P = new Float32Array(rows.length * 3),
        A = new Float32Array(rows.length * 3)
      rows.forEach((w, i) => {
        for (let a = 0; a < 3; a++) {
          P[i * 3 + a] = w[a] * grid
          A[i * 3 + a] = w[5 + a] / 127
        }
      })
      const at = new Map<string, number[]>()
      rows.forEach((w, i) => {
        const k = `${w[0]},${w[1]},${w[2]}`,
          l = at.get(k)
        if (l) l.push(i)
        else at.set(k, [i])
      })
      const keep = new Uint8Array(rows.length)
      for (const l of at.values())
        if (l.some(i => rows[i][3] !== rows[l[0]][3] || rows[i][4] !== rows[l[0]][4])) for (const i of l) keep[i] = 2 // where two colours meet the border stays
      // thin things (letters, a flag) must not melt away: then the part is simplified less
      const sizes = (l: ArrayLike<number>): Map<number, number> => {
        const m = new Map<number, number>()
        for (let k = 0; k < l.length; k += 3) {
          const [a, b, c] = [l[k] * 3, l[k + 1] * 3, l[k + 2] * 3],
            u = [0, 1, 2].map(i => P[b + i] - P[a + i]),
            v = [0, 1, 2].map(i => P[c + i] - P[a + i]),
            w = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]),
            g = K.live ? (groups.list[rows[l[k]][4]]?.[2] ?? -1) : -1
          m.set(g, (m.get(g) ?? 0) + w)
        }
        return m
      }
      const whole = K.live ? sizes(ix) : null
      let less: Uint32Array = ix
      for (let e = K.slack, n = 0; n < 6; n++, e /= 2) {
        less = MeshoptSimplifier.simplifyWithAttributes(ix, P, 3, A, 3, [e * 1.2, e * 1.2, e * 1.2], keep, 0, e, [
          'ErrorAbsolute',
          'Prune',
          'Permissive',
        ])[0]
        if (!whole) break
        const now = sizes(less)
        if ([...whole].every(([g, a]) => (now.get(g) ?? 0) > a * 0.8)) break
        if (n === 5) less = ix
      }
      if (!less.length) continue
      ix = Uint32Array.from(less)
    }
    const [remap, count] = MeshoptEncoder.reorderMesh(ix, true, true),
      v = new Uint8Array(count * 12),
      d = new DataView(v.buffer),
      uv = q.uv ? new Float32Array(count * 2) : null
    rows.forEach((row, i) => {
      const k = remap[i]
      if (k === 0xffffffff) return
      const p = k * 12
      for (let a = 0; a < 3; a++) d.setUint16(p + a * 2, row[a], true)
      v[p + 6] = row[3]
      v[p + 7] = row[4]
      for (let a = 0; a < 3; a++) d.setInt8(p + 8 + a, row[5 + a])
      v[p + 11] = 127
      if (uv) {
        uv[k * 2] = row[8]
        uv[k * 2 + 1] = row[9]
      }
    })
    head.push({
      name: q.name,
      kind: q.kind,
      at: q.at.map(x => r(x, 5)),
      min: o,
      verts: count,
      index: ix.length,
      v: add(MeshoptEncoder.encodeVertexBuffer(v, count, 12)),
      i: add(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(ix.buffer), ix.length, 4)),
      ...(uv ? { uv: Array.from(uv, x => r(x, 4)) } : {}),
    })
    tris += ix.length / 3
    verts += count
  }
  const js = Buffer.from(
      JSON.stringify({
        grid,
        groups: info.groups ?? 1,
        seconds: info.seconds ?? 0,
        colours: colours.list,
        foot: groups.list,
        points: empties,
        ...(K.single ? { moves } : {}),
        ...(lone.length ? { lone, loneAt } : {}),
        parts: head,
      }),
    ),
    pad = (4 - (js.length % 4)) % 4,
    size = Buffer.alloc(4)
  size.writeUInt32LE(js.length + pad)
  const all = Buffer.concat([size, js, Buffer.alloc(pad, 32), ...blobs])
  mkdirSync(new URL('.', 'file://' + out), { recursive: true })
  const small = gzipSync(all, { level: 9 })
  writeFileSync(out, small)
  return { bytes: all.length, gzip: small.length, tris, verts, parts: head.length }
}
const r = (x: number, n: number): number => +x.toFixed(n)
function inverse(m: V): V {
  const [a, b, c, , d, e, f, , g, h, i] = m,
    D = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e),
    n = [
      (e * i - f * h) / D,
      (c * h - b * i) / D,
      (b * f - c * e) / D,
      0,
      (f * g - d * i) / D,
      (a * i - c * g) / D,
      (c * d - a * f) / D,
      0,
      (d * h - e * g) / D,
      (b * g - a * h) / D,
      (a * e - b * d) / D,
      0,
    ]
  return [
    ...n,
    -(n[0] * m[12] + n[4] * m[13] + n[8] * m[14]),
    -(n[1] * m[12] + n[5] * m[13] + n[9] * m[14]),
    -(n[2] * m[12] + n[6] * m[13] + n[10] * m[14]),
    1,
  ]
}

if (import.meta.filename === process.argv[1]) {
  const root = new URL('../city/', import.meta.url),
    list = JSON.parse(readFileSync(new URL('models.json', root), 'utf8')) as {
      buildings: Record<
        string,
        { from: string; far?: string[]; shape?: boolean; /** its standing part is in the baked city */ baked?: boolean }
      >
      things: Record<string, { from: string; far?: string[] }>
      cab: Record<string, string>
    },
    GRID: Record<string, number> = { near: 0.005, middle: 0.01, far: 0.02, tiny: 0.03 },
    SLACK: Record<string, number> = { near: 0.012, middle: 0.03, far: 0.06, tiny: 0.12 }
  const sizes = new URL('levels.json', root),
    known: Record<string, Record<string, number>> = existsSync(sizes) ? JSON.parse(readFileSync(sizes, 'utf8')) : {}
  let sum = 0,
    zip = 0
  const say = (n: string, was: number, q: ReturnType<typeof pack>): void => {
    {
      const [id, level] = n.split(' ')
      ;(known[id] ??= {})[level] = q.tris
    }
    sum += q.bytes
    zip += q.gzip
    console.log(
      `${n.padEnd(22)} ${(was / 1e6).toFixed(2)} MB -> ${(q.bytes / 1e3).toFixed(0).padStart(5)} kB, gzip ${(q.gzip / 1e3).toFixed(0).padStart(4)} kB, ${q.tris} triangles, ${q.verts} vertices, ${q.parts} parts`,
    )
  }
  for (const [home, all] of [
    ['buildings', list.buildings],
    ['things', list.things],
  ] as const)
    for (const [id, m] of Object.entries(all))
      if (!process.env.ONLY || process.env.ONLY === id)
        for (const level of ['near', 'middle', 'far', 'tiny']) {
          const src = new URL(`../${m.from}_${level}.glb`, root).pathname
          if (!existsSync(src)) {
            console.log(`${id} ${level}: not there yet`)
            continue
          }
          if ((m as { shape?: boolean }).shape) (known[id] ??= {}).shape = 1
          else delete known[id]?.shape
          const live = !!(m as { baked?: boolean }).baked
          if (live) (known[id] ??= {}).baked = 1
          else delete known[id]?.baked
          const away = level === 'far' || level === 'tiny'
          say(
            `${id} ${level}`,
            statSync(src).size,
            pack(src, new URL(`${home}/${id}/${level}.mesh`, root).pathname, GRID[level], {
              ...(id === 'tesla' && !away
                ? {
                    swap: {
                      file: new URL('../../cab/cab3b_small.glb', root).pathname,
                      parts: {
                        live_stuck: {},
                        live_cab: {},
                        live_sold: {},
                        live_lift: {
                          stays: c => (c[0] > 0.55 && c[1] < 0.06) || (c[0] > 0.85 && c[1] > 0.8 && c[2] < 0.8),
                          at: [0, 0, -1.5, 0, 0, 1.5, 0, 0, 1.5, 0, 0, 0, 0.05, 0.3, 0, 1],
                        },
                      },
                    },
                  }
                : {}),
              live,
              only: (m as { only?: string[] }).only,
              rest: ['far', 'middle', 'near']
                .slice(level === 'tiny' ? 0 : level === 'far' ? 1 : level === 'middle' ? 2 : 3)
                .map(l => new URL(`../${m.from}_${l}.glb`, root).pathname)
                .filter(f => existsSync(f)),
              slack: SLACK[level] * +(process.env.SLACK ?? 1),
              floor: true,
              kind: n => (!away && n.startsWith('live_commits') ? 'cells' : ''),
              keep: n => n.startsWith('live_') && (!away || (m.far ?? []).some(f => n.startsWith(f))),
            }),
          )
        } // from afar only the big moving parts stay apart
  if (!process.env.ONLY || process.env.ONLY === 'cab')
    for (const [level, from] of Object.entries(list.cab)) {
      const src = new URL(`../${from}`, root).pathname
      if (existsSync(src))
        say(
          `cab ${level}`,
          statSync(src).size,
          pack(src, new URL(`cab/${level}.mesh`, root).pathname, 0.001, {
            single: true,
            keep: n => /^(live_|door_[LR]$|wheel_|cab_door)/.test(n),
            kind: (_n, mat) =>
              /glassIn/.test(mat) ? 'inside' : /glass/.test(mat) ? 'glass' : /screen/.test(mat) ? 'screen' : '',
          }),
        )
    }
  const ride = new URL('cab/ride.mesh', root)
  if (existsSync(ride)) {
    // where one sits and where the screen is, for the camera
    const b = gunzipSync(readFileSync(ride)),
      h = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)).toString()),
      s = h.parts.find((p: any) => p.kind === 'screen'),
      e = h.points.cam_seat,
      l = h.points.cam_seat_look
    if (s && e) {
      const m = s.at,
        lo = s.min.map((v: number) => v * h.grid),
        seat = {
          x: r(e[0], 3),
          z: r(e[2], 3),
          up: r(l ? Math.atan2(l[2] - e[2], l[0] - e[0]) : 0, 4),
          sx: r(m[12], 4),
          sz: r(m[14], 4),
          half: r(-lo[0], 4),
          tall: r(-lo[2], 4),
          lean: r(Math.atan2(m[8], m[10]), 4),
        }
      writeFileSync(new URL('cab/seat.json', root), JSON.stringify(seat) + '\n')
      console.log('seat', JSON.stringify(seat))
    }
  }
  writeFileSync(sizes, JSON.stringify(known) + '\n') // how many triangles every level has: the page shares them out before it loads anything
  console.log(`together ${(sum / 1e6).toFixed(2)} MB, gzip ${(zip / 1e6).toFixed(2)} MB`)
}
