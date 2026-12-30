import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { MeshoptDecoder as D } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
/** Height of the road on a finished model exactly as the page draws it. at = where the model stands; null: no such model. */
export async function deckOf(
  file: URL,
  at: number[],
): Promise<((x: number, y: number, most: number) => number) | null> {
  if (!existsSync(file)) return null
  await D.ready
  const b = gunzipSync(readFileSync(file)),
    n = b.readUInt32LE(0),
    h = JSON.parse(b.subarray(4, 4 + n).toString()),
    B = b.subarray(4 + n),
    flat: number[][] = []
  for (const p of h.parts) {
    if (p.name) continue
    const v = new Uint8Array(p.verts * 12),
      ix = new Uint8Array(p.index * 4)
    D.decodeVertexBuffer(v, p.verts, 12, B.subarray(p.v[0], p.v[0] + p.v[1]))
    D.decodeIndexBuffer(ix, p.index, 4, B.subarray(p.i[0], p.i[0] + p.i[1]))
    const q = new Uint16Array(v.buffer),
      I = new Uint32Array(ix.buffer),
      w = (i: number): number[] => [0, 1, 2].map(k => (q[i * 6 + k] + p.min[k]) * h.grid + p.at[12 + k] + (at[k] ?? 0))
    for (let i = 0; i < p.index; i += 3) {
      const t = [...w(I[i]), ...w(I[i + 1]), ...w(I[i + 2])]
      if (Math.abs((t[3] - t[0]) * (t[7] - t[1]) - (t[4] - t[1]) * (t[6] - t[0])) > 1e-6) flat.push(t)
    }
  }
  return (x, y, most) => {
    let best = -1
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of flat) {
      if (Math.min(ax, bx, cx) > x || Math.max(ax, bx, cx) < x || Math.min(ay, by, cy) > y || Math.max(ay, by, cy) < y)
        continue
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy),
        u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d,
        v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      const z = u * az + v * bz + (1 - u - v) * cz
      if (z > best && z < most) best = z
    }
    return best
  }
}
