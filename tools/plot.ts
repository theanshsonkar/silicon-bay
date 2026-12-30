/** Puts a startup on a free plot, so that it can be seen in the city.
 *  npm run plot -- sock-finder            only checks startups/sock-finder
 *  npm run plot -- sock-finder free-9     checks it and builds it on the plot free-9 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { pack, readGlb } from './pack.ts'

/** what a building may weigh, so that the city stays fast on a phone */ export const MOST = {
  triangles: 10_000,
  bytes: 2_000_000,
  words: 12,
  /** metres that stay free at the edge of the plot */ edge: 1,
}
export interface Startup {
  name: string
  website: string
  what: string
  contact: string
}
export interface Plot {
  size: [number, number]
  height: number
}
/** Everything that is wrong with a startup's folder, in words its maker understands. */
export function faults(s: Partial<Startup>, glb: string, plot: Plot): string[] {
  const bad: string[] = []
  for (const k of ['name', 'website', 'what', 'contact'] as const)
    if (typeof s[k] !== 'string' || !s[k]!.trim()) bad.push(`startup.json: "${k}" is missing`)
  if (s.website && !/^https:\/\/[^\s"'<>]+$/.test(s.website))
    bad.push('startup.json: "website" has to begin with https://')
  const words = (s.what ?? '').trim().split(/\s+/).length
  if (words > MOST.words) bad.push(`startup.json: "what" has ${words} words, at most ${MOST.words}`)
  if (!existsSync(glb)) return [...bad, 'building.glb is missing']
  const weight = statSync(glb).size
  if (weight > MOST.bytes) bad.push(`building.glb: ${(weight / 1e6).toFixed(1)} MB, at most ${MOST.bytes / 1e6} MB`)
  const packed = readGlb(glb).json.extensionsRequired as string[] | undefined
  if (packed?.length) return [...bad, `building.glb: please export it without compression (${packed.join(', ')})`]
  const m = measure(glb)
  if (m.pictures) bad.push('building.glb: has pictures (textures). Only plain colours, please')
  if (m.triangles > MOST.triangles) bad.push(`building.glb: ${m.triangles} triangles, at most ${MOST.triangles}`)
  const [w, d] = plot.size.map(v => v - 2 * MOST.edge)
  if (m.max[0] > w / 2 || m.min[0] < -w / 2 || m.max[1] > d / 2 || m.min[1] < -d / 2)
    bad.push(
      `building.glb: reaches from ${m.min[0].toFixed(1)} to ${m.max[0].toFixed(1)} m across and from ${m.min[1].toFixed(1)} to ${m.max[1].toFixed(1)} m deep; there is room for ${w} x ${d} m around the middle`,
    )
  if (m.max[2] > plot.height) bad.push(`building.glb: ${m.max[2].toFixed(1)} m high, at most ${plot.height} m`)
  if (Math.abs(m.min[2]) > 0.5) bad.push(`building.glb: its foot is at ${m.min[2].toFixed(1)} m and has to be at 0`)
  return bad
}
/** Size in metres (x across, y deep, z up), triangles, and whether there are pictures in it. */
export function measure(glb: string): { min: number[]; max: number[]; triangles: number; pictures: boolean } {
  const { json: j, get } = readGlb(glb),
    min = [1e9, 1e9, 1e9],
    max = [-1e9, -1e9, -1e9],
    kids = new Set(j.nodes.flatMap((n: any) => n.children ?? []))
  let triangles = 0
  const go = (i: number, up: Move[]): void => {
    const n = j.nodes[i],
      own = [place(n), ...up]
    if (n.mesh !== undefined)
      for (const p of j.meshes[n.mesh].primitives) {
        const P = get(p.attributes.POSITION)
        triangles += get(p.indices).n / 3
        for (let k = 0; k < P.n; k++) {
          const [x, y, z] = own.reduce<number[]>((q, f) => f(q), [P.a[k * 3], P.a[k * 3 + 1], P.a[k * 3 + 2]])
          ;[x, -z, y].forEach((v, a) => {
            min[a] = Math.min(min[a], v)
            max[a] = Math.max(max[a], v)
          })
        }
      }
    for (const c of n.children ?? []) go(c, own)
  }
  j.nodes.forEach((_: any, i: number) => {
    if (!kids.has(i)) go(i, [])
  })
  return { min, max, triangles, pictures: !!j.images?.length }
}
type Move = (p: number[]) => number[]
function place(n: any): Move {
  const M = n.matrix
  if (M) return ([x, y, z]) => [0, 1, 2].map(r => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r])
  const [a, b, c, w] = n.rotation ?? [0, 0, 0, 1],
    s = n.scale ?? [1, 1, 1],
    t = n.translation ?? [0, 0, 0]
  return p => {
    const v = p.map((q, i) => q * s[i]),
      u = [b * v[2] - c * v[1] + w * v[0], c * v[0] - a * v[2] + w * v[1], a * v[1] - b * v[0] + w * v[2]]
    return [
      v[0] + 2 * (b * u[2] - c * u[1]) + t[0],
      v[1] + 2 * (c * u[0] - a * u[2]) + t[1],
      v[2] + 2 * (a * u[1] - b * u[0]) + t[2],
    ]
  }
}

if (import.meta.filename === process.argv[1]) {
  const [name, id] = process.argv.slice(2),
    root = new URL('../', import.meta.url),
    at = (p: string): string => new URL(p, root).pathname,
    read = (p: string): any => JSON.parse(readFileSync(at(p), 'utf8'))
  if (!/^[a-z0-9-]+$/.test(name ?? '') || !existsSync(at(`startups/${name}/startup.json`)))
    throw Error('Which startup? For example: npm run plot -- sock-finder free-9')
  if (id && !/^free-[1-9]$/.test(id)) throw Error('Which plot? free-1 to free-9')
  const where = `city/buildings/${id ?? 'free-9'}/building.json`,
    b = read(where),
    xs = b.outline.map((p: number[]) => p[0]),
    ys = b.outline.map((p: number[]) => p[1]),
    s = read(`startups/${name}/startup.json`) as Startup,
    glb = at(`startups/${name}/building.glb`),
    bad = faults(s, glb, {
      size: [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)],
      height: b.height,
    })
  if (bad.length) {
    console.error(`${name} does not fit yet:\n- ${bad.join('\n- ')}`)
    process.exit(1)
  }
  const m = measure(glb)
  console.log(`${name} fits: ${m.triangles} triangles, ${m.max[2].toFixed(1)} m high`)
  if (id) {
    const levels = read('city/levels.json'),
      tiles = read('city/blocks/tiles.json')
    levels[id] = {}
    for (const [level, grid, slack] of [
      ['near', 0.005, 0.012],
      ['middle', 0.01, 0.03],
      ['far', 0.02, 0.06],
      ['tiny', 0.03, 0.12],
    ] as const)
      levels[id][level] = pack(glb, at(`city/buildings/${id}/${level}.mesh`), grid, {
        slack,
        floor: true,
        keep: () => false,
      }).tris
    writeFileSync(at('city/levels.json'), JSON.stringify(levels) + '\n')
    tiles.own = [...new Set([...tiles.own, id])]
    writeFileSync(at('city/blocks/tiles.json'), JSON.stringify(tiles) + '\n')
    writeFileSync(
      at(where),
      JSON.stringify({
        ...b,
        name: s.name,
        state: 'company',
        startup: name,
        use: undefined,
        card: { line: s.what, short: s.name, checked: true, link: s.website },
      }),
    )
    console.log(
      `It stands on ${id}. Look at it: npm run dev, then #view=bird at the end of the address; it is in ${b.district}`,
    )
  }
}
