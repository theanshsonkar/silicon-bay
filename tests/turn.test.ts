import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { World } from '../src/sim/world.ts'
import { LOOP, Net } from '../src/sim/net.ts'
import { DRIVE, JUMP, TOUR } from '../src/sim/cab.ts'
import { innerLanes, Router } from '../src/sim/route.ts'
import type { MapFile, P2 } from '../src/sim/mapformat.ts'
import { Judge } from './tools.ts'
/** the city with a turning circle at every end of a road, also where the map has none yet */
function circled(m: MapFile): MapFile {
  return {
    ...m,
    gates: m.gates.map(g => {
      if (g.turn) return g
      const p = m.roads.find(r => r.id === g.road)!.points,
        [a, b] = g.end === 'end' ? [p[p.length - 1], p[p.length - 2]] : [p[0], p[1]],
        l = Math.hypot(a[0] - b[0], a[1] - b[1])
      return {
        ...g,
        turn: {
          at: [a[0] + ((a[0] - b[0]) / l) * 12.5, a[1] + ((a[1] - b[1]) / l) * 12.5] as P2,
          r: 9.5,
          island: 5.5,
          outer: 13.5,
        },
      }
    }),
  }
}
const city = circled(readMap('city')),
  net = new Net(city),
  loops = [...net.open],
  inner = innerLanes(net)

test('turning circles: every road out of the city has one, wide enough, and cars go round it', () => {
  expect(loops.length).toBe(city.gates.length)
  expect(net.faults.filter(f => f.hard)).toEqual([])
  for (const l of loops) {
    expect(net.kind[l]).toBe(LOOP)
    let room = 9
    for (let k = 0; k < net.cnt[l]; k++)
      room = Math.min(room, net.field.at(net.X[net.off[l] + k], net.Y[net.off[l] + k]))
    expect(room, net.roads[net.edges[net.owner[l]].road].def.id).toBeGreaterThan(1.4)
  }
  const w = new World(city, { seed: 4, net }),
    T = w.traffic,
    seen = new Set<number>(),
    j = new Judge(w)
  for (let i = 0; i < 30 * 240; i++) {
    w.step()
    if (i % 5 === 0) j.look()
    j.step()
    for (let c = 1; c < T.n; c++)
      if (loops.includes(T.path[c * 12 + 1])) {
        seen.add(T.path[c * 12 + 1])
        expect(T.seen[c]).toBe(1)
      }
  }
  expect(seen.size).toBe(loops.length)
  expect(j.carsTouch.slice(0, 3)).toEqual([])
  expect(j.jumps.slice(0, 3)).toEqual([])
}, 20000)
test('the visitor drives out on every road and lets go before, in or behind the circle: the cab comes back by itself, without a jump', () => {
  const back: number[] = []
  loops.forEach(loop =>
    [-14, 0.5, 12].forEach((where, m) => {
      const w = new World(city, { seed: 3 + m, net }),
        C = w.cab,
        R = new Router(net),
        out = net.fromLane[loop],
        home = net.toLane[loop],
        from = net.next.findIndex(q => q.includes(out)),
        start = net.fromLane[from],
        x = net.X[net.off[start] + 40],
        y = net.Y[net.off[start] + 40]
      expect(C.place(x, y, null)).toBe(true)
      for (let i = 0; i < 60; i++) w.step()
      const j = new Judge(w)
      C.take()
      expect(C.mode).toBe(DRIVE)
      // a careful hand: always towards the place seven metres further on the way
      const X: number[] = [],
        Y: number[] = [],
        L: number[] = []
      expect(R.find(C.onLink, C.onS, home, net.len[home])).toBeGreaterThan(0)
      for (const l of [C.onLink, ...Array.from(R.out.slice(0, R.count))])
        for (let k = 0; k < net.cnt[l]; k++) {
          X.push(net.X[net.off[l] + k])
          Y.push(net.Y[net.off[l] + k])
          L.push(l)
        }
      const outN = L.indexOf(loop),
        inN = L.lastIndexOf(loop),
        goal = Math.min(
          X.length - 1,
          where < 0 ? outN + where * 2 : where < 1 ? Math.round((outN + inN) / 2) : inN + where * 2,
        )
      let at = 0,
        i = 0,
        still = 0,
        rev = 0
      for (; i < 30 * 150 && C.mode === DRIVE; i++) {
        for (
          let k = 0;
          k < 40 &&
          at < X.length - 1 &&
          Math.hypot(X[at + 1] - C.x, Y[at + 1] - C.y) <= Math.hypot(X[at] - C.x, Y[at] - C.y) + 0.05;
          k++
        )
          at++
        const q = Math.min(X.length - 1, at + 14)
        /* somebody in the way for five seconds: a bit back, as anybody would */ if (rev > 0) rev--
        else if ((still = Math.abs(C.speed) < 0.1 ? still + 1 : 0) > 150) {
          rev = 60
          still = 0
        }
        C.aiming = rev === 0
        C.gas = rev ? -1 : 0
        C.aimX = X[q]
        C.aimY = Y[q]
        w.step()
        if (i % 5 === 0) j.look()
        j.step()
        if (at >= goal) C.release()
      }
      const name = `${net.roads[net.edges[net.owner[loop]].road].def.id} ${where}`
      expect(at, name + ' got there').toBeGreaterThanOrEqual(goal)
      let t = 0
      for (; t < 30 * 40 && (C.mode as number) !== TOUR; t++) {
        w.step()
        j.look()
        j.step()
        expect(C.mode, name + ' jumps').not.toBe(JUMP)
      }
      expect(C.mode, name).toBe(TOUR)
      back.push(t / 30)
      for (let k = 0; k < 30 * 120 && !inner.has(C.onLink); k++) {
        w.step()
        if (k % 5 === 0) j.look()
        j.step()
        expect(C.mode).not.toBe(JUMP)
      }
      expect(inner.has(C.onLink), name + ' is back in the city').toBe(true)
      for (let k = 0; k < 30 * 20; k++) {
        w.step()
        j.step()
        expect(C.mode).toBe(TOUR)
      }
      expect(j.offRoad.slice(0, 3), name).toEqual([])
      expect(j.jumps.slice(0, 3), name).toEqual([])
    }),
  )
  console.log(
    `let go outside: back on the lane after ${Math.min(...back).toFixed(1)} to ${Math.max(...back).toFixed(1)} s`,
  )
}, 60000)
