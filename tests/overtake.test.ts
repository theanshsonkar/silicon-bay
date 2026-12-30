import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { Judge } from './tools.ts'
/** Overtaking with the wheel in hand: out, past, back, with and without somebody coming. */
const city = readMap('city'),
  net = new Net(city),
  lanes = net.lines
    .map((_, l) => l)
    .filter(
      l =>
        net.kind[l] === 0 &&
        ((net.len[l] > 95 && !net.laneGate[l]) ||
          (net.roads[net.edges[net.owner[l]].road].def.id === 'bridge' && net.len[l] > 60)),
    )
const other = (l: number): number => {
  const k = net.off[l] + (net.cnt[l] >> 1)
  let best = -1,
    d = 1e9
  for (const q of lanes) {
    if (q === l) continue
    for (let i = 0; i < net.cnt[q]; i += 2) {
      const o = net.off[q] + i,
        e = Math.hypot(net.X[o] - net.X[k], net.Y[o] - net.Y[k])
      if (e < d && Math.cos(net.H[o] - net.H[k]) < -0.7) {
        d = e
        best = q
      }
    }
  }
  return d < 9 ? best : -1
}
interface Run {
  time: number
  braked: number
  touched: number
  back: boolean
  stood: number
  bad: string[]
  far: number
}
const pass = (l: number, o: { coming?: number; truck?: boolean; letGo?: boolean; keys?: boolean }): Run | null => {
  const w = new World(city, { seed: 5, net }),
    T = w.traffic,
    C = w.cab,
    opp = other(l)
  if (o.coming && opp < 0) return null
  for (let i = 0; i < 30; i++) w.step()
  const free = (): void => {
    for (let c = 1; c < T.n; c++) if (T.mode[c] === 0) T.lift(c, 2)
  }
  free()
  if (T.mode[0] === 0) T.lift(0, 2)
  T.put(0, l, 6)
  T.v[0] = 8
  C.mode = 0
  C.take()
  T.cabV = 9
  let c = 1
  const truck = o.truck
  while (truck ? !T.truck[c] : T.truck[c] || T.kind[c] > 3) c++
  T.put(c, l, 24)
  T.v[c] = 9
  if (o.coming) {
    let q = 1
    while (q === c || T.truck[q] || T.kind[q] > 3) q++
    const s = net.len[opp] - Math.min(net.len[l], o.coming)
    if (s < 4) return null
    T.put(q, opp, s)
    T.v[q] = 9
  }
  const j = new Judge(w),
    r: Run = { time: -1, braked: 0, touched: 0, back: false, stood: 0, bad: [], far: 0 }
  C.gas = 1
  let was = T.cabV,
    out = false
  for (let i = 0; i < 30 * 14; i++) {
    const near = T.s[c] - C.onS,
      on = T.path[c * 12 + 1] === l && C.onLink === l
    C.steer = on && near > 4 && near < 15 && !out ? 1 : 0
    if (C.steer) r.far++
    if (r.far > (o.keys ? 40 : 18)) out = true
    if (o.letGo && on && Math.abs(near) < 2) C.gas = 0
    w.step()
    j.step()
    if (i % 3 === 0) j.look()
    if (on) {
      if (r.time < 0 && r.far) r.braked = Math.max(r.braked, (was - T.cabV) * 30)
      if (T.cabV < 0.3) r.stood++
      if (r.time < 0 && r.far && near < -6.5) r.time = i / 30
    }
    was = T.cabV
    if (r.time >= 0 && i / 30 > r.time + 3) break
  }
  r.bad = [...j.carsTouch, ...j.peopleHit]
  return r
}
const all = (o: Parameters<typeof pass>[1]): Run[] => lanes.map(l => pass(l, o)).filter(r => r !== null),
  sum = (name: string, R: Run[]): Run[] => {
    const t = R.filter(r => r.time > 0)
      .map(r => r.time)
      .sort((a, b) => a - b)
    console.log(
      `${name}: ${t.length} of ${R.length} past, ${t[0]?.toFixed(1)} to ${t.at(-1)?.toFixed(1)} s, middle ${t[t.length >> 1]?.toFixed(1)} s from the start of the test; stood at most ${(Math.max(...R.map(r => r.stood)) / 30).toFixed(1)} s; touched ${R.filter(r => r.bad.length).length}`,
    )
    expect(R.flatMap(r => r.bad)).toEqual([])
    return R
  }
test('overtaking on every long street, in bends and on the bridge: car, truck, a key that stays down', () => {
  for (const [n, o] of [
    ['car', {}],
    ['key held', { keys: true }],
    ['truck', { truck: true }],
  ] as [string, object][]) {
    const R = sum(n, all(o)),
      t = R.filter(r => r.time > 0)
        .map(r => r.time)
        .sort((a, b) => a - b)
    expect(t.length / R.length).toBeGreaterThan(0.85)
    expect(t[t.length >> 1]).toBeLessThan(6.5)
  }
}, 60000)
test('overtaking while somebody comes, or letting go in the middle: nobody is touched, nobody stands for ever', () => {
  for (const [n, o] of [
    ['coming at 70 m', { coming: 70 }],
    ['coming at 45 m', { coming: 45 }],
    ['let go', { letGo: true }],
  ] as [string, object][])
    for (const r of sum(n, all(o))) expect(r.stood / 30).toBeLessThan(9)
}, 60000)
