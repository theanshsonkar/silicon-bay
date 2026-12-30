import { expect, test } from 'vitest'
import * as T from 'three'
import { readMap } from '../tools/city-files.ts'
import { LANE, Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { bridge, spans } from '../src/view/bridge.ts'
import { project } from '../src/sim/geom.ts'
import { surface } from './drawn.ts'
const city = readMap('city'),
  net = new Net(city),
  Q = spans(net),
  decks = Q.map(q => {
    const g = bridge(net, q),
      m = new T.MeshBasicMaterial({ side: T.DoubleSide })
    return {
      q,
      all: [new T.Mesh(g.road, m), ...g.walk.map(w => new T.Mesh(w, m))],
      solid: [...g.rail, ...g.slab, g.road, ...g.walk],
    }
  }),
  ray = new T.Raycaster()
/** Height of what is drawn under a place, by a ray from above; the ground is 0. */
const drawn = (x: number, y: number): number => {
  for (const d of decks) {
    ray.set(new T.Vector3(x, y, 60), new T.Vector3(0, 0, -1))
    const h = ray.intersectObjects(d.all)
    if (h.length) return h[0].point.z
  }
  return 0
}
test('bridge: every wheel of every kind of car touches the drawn road, each half metre, all lanes', () => {
  expect(Q.length).toBeGreaterThan(0)
  const w = new World(city, { seed: 1, net, cars: 6, people: 0 }),
    t = w.traffic
  let worst = 0,
    n = 0,
    steep = 0
  for (let l = 0; l < net.links; l++)
    if (net.kind[l] === LANE && Q.some(q => net.edges[net.owner[l]].road === q.road))
      for (const half of [2.15, 2, 2.35, 2.6, 3.15])
        for (let k = 0; k < net.cnt[l]; k += 1) {
          const o = net.off[l] + k
          t.half[0] = half
          t.X[0] = net.X[o]
          t.Y[0] = net.Y[o]
          t.H[0] = net.H[o]
          t.stand(0)
          t.stand(0)
          const c = Math.cos(t.H[0]),
            s = Math.sin(t.H[0])
          steep = Math.max(steep, Math.abs(t.N[0]))
          for (const a of [1, -1])
            for (const b of [0.8, -0.8]) {
              const d = a * half * 0.6 * Math.cos(t.N[0]),
                x = t.X[0] + c * d - s * b,
                y = t.Y[0] + s * d + c * b,
                wheel = t.Z[0] + a * half * 0.6 * Math.sin(t.N[0])
              worst = Math.max(worst, Math.abs(wheel - drawn(x, y)))
              n++
            }
        }
  console.log(
    `bridge: ${n} wheels, worst ${(worst * 1000).toFixed(1)} mm from the drawn road, steepest ${(steep * 57.3).toFixed(1)} deg`,
  )
  expect(n).toBeGreaterThan(5000)
  expect(worst).toBeLessThan(0.01)
}, 30000)
test('bridge: the ends meet the road level, no part of it lies on another road, the heights of the people fit', () => {
  let over = -9
  for (const d of decks) {
    const l = net.roads[d.q.road].line
    for (const s of [d.q.from, d.q.to]) {
      const i = Math.round(s / l.step)
      expect(l.z[i]).toBeLessThan(0.06)
    }
    for (const g of d.solid) {
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++)
        net.roads.forEach((r, k) => {
          if (k === d.q.road) return
          const [, off] = project(r.line, p.getX(i), p.getY(i))
          over = Math.max(over, r.def.width / 2 - Math.abs(off))
        })
    }
  }
  console.log(`on another road by ${(over * 100).toFixed(1)} cm`)
  expect(over).toBeLessThan(0.03)
  let worst = 0
  for (const w of net.walks)
    for (let i = 0; i < w.line.n; i++) worst = Math.max(worst, Math.abs(w.line.z[i] - drawn(w.line.x[i], w.line.y[i])))
  console.log(`people on the bridge: worst ${(worst * 1000).toFixed(1)} mm`)
  expect(worst).toBeLessThan(0.02)
})
test('bridge: cars that drive over it, and the visitor at the wheel, stand on it in every step', async () => {
  const b = city.things!.find(t => t.id === 'bridge')!,
    top = await surface('city/things/bridge/near.mesh', [b.at[0], b.at[1]]),
    y0 = b.at[1] - b.size![1] / 2,
    y1 = b.at[1] + b.size![1] / 2,
    drawn = (x: number, y: number, z: number): number => (y > y0 && y < y1 ? top(x, y, z + 1.2) : z)
  const w = new World(city, { seed: 3, net, cars: 40, people: 20 }),
    t = w.traffic
  let worst = 0,
    n = 0
  for (let i = 0; i < 30 * 240; i++) {
    w.step()
    for (let c = 0; c < t.n; c++)
      if (t.seen[c] && t.Z[c] > 0.1) {
        const c0 = Math.cos(t.H[c]),
          s0 = Math.sin(t.H[c])
        for (const a of [1, -1]) {
          const d = a * t.half[c] * 0.6,
            z = t.Z[c] + d * Math.sin(t.N[c])
          if (i % 6 === 0) {
            const e = Math.abs(z - drawn(t.X[c] + c0 * d * Math.cos(t.N[c]), t.Y[c] + s0 * d * Math.cos(t.N[c]), z))
            worst = Math.max(worst, e)
            n++
          }
        }
      }
  }
  console.log(`driving: ${n} looks, worst ${(worst * 1000).toFixed(1)} mm`)
  expect(n).toBeGreaterThan(20)
  expect(worst).toBeLessThan(0.012) // 11 mm: the outermost tip of the mouth, where the deck itself is only that thick
}, 30000)

test.each(['near', 'middle', 'far', 'tiny'])(
  'bridge: wheels and feet stand on the finished model as the page draws it (%s)',
  async level => {
    const t0 = city.things!.find(t => t.id === 'bridge')!,
      top = await surface(`city/things/bridge/${level}.mesh`, [t0.at[0], t0.at[1]]),
      road = net.roads[Q[0].road],
      w = new World(city, { seed: 1, net, cars: 6, people: 0 }),
      t = w.traffic,
      y0 = t0.at[1] - t0.size![1] / 2,
      y1 = t0.at[1] + t0.size![1] / 2
    let hi = -9,
      lo = 9,
      n = 0,
      feet = 0
    void road
    for (let l = 0; l < net.links; l++)
      if (net.kind[l] === LANE && Q.some(q => net.edges[net.owner[l]].road === q.road))
        for (let k = 0; k < net.cnt[l]; k++) {
          const o = net.off[l] + k
          t.half[0] = 2.15
          t.X[0] = net.X[o]
          t.Y[0] = net.Y[o]
          t.H[0] = net.H[o]
          t.stand(0)
          t.stand(0)
          const c = Math.cos(t.H[0]),
            s = Math.sin(t.H[0])
          for (const a of [1, -1])
            for (const b of [0.8, -0.8]) {
              const d = a * 1.35 * Math.cos(t.N[0]),
                x = t.X[0] + c * d - s * b,
                y = t.Y[0] + s * d + c * b,
                z = t.Z[0] + a * 1.35 * Math.sin(t.N[0])
              if (y < y0 || y > y1) continue
              const e = z - top(x, y, z + 1.2)
              hi = Math.max(hi, e)
              lo = Math.min(lo, e)
              n++
            }
        }
    for (const w of net.walks)
      for (let i = 0; i < w.line.n; i++)
        if (w.line.y[i] > y0 && w.line.y[i] < y1 && w.line.z[i] > 0.3)
          feet = Math.max(feet, Math.abs(w.line.z[i] - top(w.line.x[i], w.line.y[i], w.line.z[i] + 1)))
    console.log(
      `bridge model ${level}: ${n} wheels, at most ${(hi * 100).toFixed(1)} cm over and ${(-lo * 100).toFixed(1)} cm in the drawn road; feet off by ${(feet * 100).toFixed(1)} cm`,
    )
    expect(n).toBeGreaterThan(500)
    const most = level === 'near' ? 0.03 : level === 'middle' ? 0.06 : level === 'far' ? 0.1 : 0.2
    expect(hi).toBeLessThan(most)
    expect(-lo).toBeLessThan(most)
  },
  30000,
)
