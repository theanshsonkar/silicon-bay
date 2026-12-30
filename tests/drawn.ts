import { readFileSync } from 'node:fs'
import { unpack } from '../src/view/unpack.ts'
/** Triangles of a packed model as the page draws them, in a grid: asks for the height of what is drawn under a place. */
export async function surface(
  file: string,
  at: [number, number],
): Promise<(x: number, y: number, below: number) => number> {
  const h = await unpack(readFileSync(file).toString('base64'), false),
    T: number[] = [],
    cells = new Map<number, number[]>(),
    C = 1,
    key = (i: number, j: number): number => (i + 500) * 1000 + j + 500
  for (const p of h.parts) {
    const v = (i: number): number[] => [0, 1, 2].map(k => (p.place[i * 4 + k] + p.min[k]) * h.grid),
      o = p.at
    const w = (i: number): number[] => {
      const q = v(i)
      return [
        o[0] * q[0] + o[4] * q[1] + o[8] * q[2] + o[12] + at[0],
        o[1] * q[0] + o[5] * q[1] + o[9] * q[2] + o[13] + at[1],
        o[2] * q[0] + o[6] * q[1] + o[10] * q[2] + o[14],
      ]
    }
    for (let i = 0; i < p.index; i += 3) {
      const a = w(p.list[i]),
        b = w(p.list[i + 1]),
        c = w(p.list[i + 2])
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-7) continue
      const n = T.length
      T.push(...a, ...b, ...c)
      for (let x = Math.floor(Math.min(a[0], b[0], c[0]) / C); x <= Math.max(a[0], b[0], c[0]) / C; x++)
        for (let y = Math.floor(Math.min(a[1], b[1], c[1]) / C); y <= Math.max(a[1], b[1], c[1]) / C; y++) {
          const k = key(x, y),
            l = cells.get(k)
          if (l) l.push(n)
          else cells.set(k, [n])
        }
    }
  }
  return (x, y, below) => {
    let best = 0
    for (const n of cells.get(key(Math.floor(x / C), Math.floor(y / C))) ?? []) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = T.slice(n, n + 9),
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy),
        u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d,
        v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      const z = u * az + v * bz + (1 - u - v) * cz
      if (z > best && z < below) best = z
    }
    return best
  }
}
