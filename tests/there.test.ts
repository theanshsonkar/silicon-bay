import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { Rig } from '../src/cam/rig.ts'
import { Show } from '../src/show/show.ts'
import { Solid } from '../src/cam/solid.ts'
/** "Be there now" and "Drive there": always the whole scene of exactly this company, whatever is going on. */
const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city),
  ids = (city.visits ?? []).flatMap(d => d.show.map(s => s.id))
const bench = (seed = 1): { w: World; r: Rig; run: (s: number, each?: () => boolean | void) => void } => {
  const w = new World(city, { seed, net }),
    r = new Rig(w, solid),
    show = new Show(w)
  r.aspect = 1.68
  r.launch = (a, b) => show.forVisit(a, b)
  w.cab.park(1)
  r.start('tour')
  r.choose('behind')
  let k = 0
  return {
    w,
    r,
    run: (s, each) => {
      for (let i = 0; i < s * 60; i++) {
        if (k++ % 2 === 0) {
          w.step()
          show.step(1 / 30, r)
        }
        w.blend = k % 2 ? 0.5 : 0.999
        r.update(1 / 60)
        if (each?.()) return
      }
    },
  }
}
const states: [string, (b: ReturnType<typeof bench>) => void][] = [
  ['on the road', b => b.run(3)],
  [
    'in the seat',
    b => {
      b.r.choose('seat')
      b.run(4)
    },
  ],
  [
    'from above',
    b => {
      b.r.whole()
      b.run(4)
    },
  ],
  [
    'on the way up',
    b => {
      b.run(1)
      b.r.whole()
      b.run(0.4)
    },
  ],
  [
    'during another visit',
    b => {
      b.r.there('hugging-face')
      b.run(2.5)
    },
  ],
  [
    'during a launch',
    b => {
      b.r.there('spacex')
      b.run(9)
    },
  ],
  [
    'in the row',
    b => {
      b.r.there('notion')
      b.run(4)
    },
  ],
  [
    'with the wheel in hand',
    b => {
      b.run(9)
      b.w.cab.take()
      b.w.cab.gas = 1
      b.run(3)
    },
  ],
  [
    'while it finds its way back',
    b => {
      b.run(9)
      b.w.cab.take()
      b.w.cab.gas = 1
      b.w.cab.steer = 0.4
      b.run(2)
      b.w.cab.release()
      b.run(0.2)
    },
  ],
  [
    'while it changes over',
    b => {
      b.run(5)
      b.w.cab.jump(3)
      b.run(0.2)
    },
  ],
  [
    'in the film',
    b => {
      b.run(1)
      b.r.setFilm(true)
      b.run(2)
    },
  ],
  [
    'with the visits switched off',
    b => {
      b.r.visits = false
      b.run(3)
    },
  ],
]
const scene = (b: ReturnType<typeof bench>, id: string, name: string): string => {
  const def = city.visits!.find(d => d.show.some(s => s.id === id))!,
    i = def.show.findIndex(s => s.id === id),
    at = def.show[i].t
  b.r.there(id)
  b.run(0.6)
  const v = b.r.visit
  if (!v || v.def !== def || b.r.showing !== 'visit') return `${name} ${id}: no scene`
  if (b.r.shown !== i) return `${name} ${id}: shows ${def.show[b.r.shown].id}`
  if (v.t > at + (def.to ? 3 : 0.6)) return `${name} ${id}: begins at ${v.t.toFixed(1)}, not at ${at}`
  const C = b.w.cab
  if (C.mode !== 0) return `${name} ${id}: cab in state ${C.mode}`
  if (C.fade < 0.99) return `${name} ${id}: cab not there`
  if (solid.at(C.x, C.y, 0.8, 0)) return `${name} ${id}: cab in a wall`
  for (let c = 1; c < b.w.traffic.n; c++)
    if (b.w.traffic.seen[c] && Math.hypot(b.w.traffic.X[c] - C.x, b.w.traffic.Y[c] - C.y) < 1.7)
      return `${name} ${id}: a car stands in the cab`
  return ''
}
test('be there now: every company, from every state of the ride, scene from its first key', () => {
  const bad: string[] = []
  ids.forEach((id, k) => {
    for (const q of [k % states.length, (k * 5 + 3) % states.length, (k * 7 + 6) % states.length]) {
      const b = bench(k + 1)
      states[q][1](b)
      const e = scene(b, id, states[q][0])
      if (e) bad.push(e)
    }
  })
  expect(bad).toEqual([])
}, 60000)
test('be there now: every state with four companies, twice in a row, then the ride goes on', () => {
  const bad: string[] = []
  for (const [name, go] of states)
    for (const id of ['openai', 'uber', 'spacex', 'github']) {
      const b = bench(7)
      go(b)
      for (const n of [1, 2]) {
        const e = scene(b, id, name + ' ' + n)
        if (e) bad.push(e)
        b.run(1.2)
      }
      b.run(26, () => !b.r.visit || b.r.visit.kind === 'along')
      if (b.r.visit && b.r.visit.kind !== 'along') bad.push(`${name} ${id}: does not end`)
      const o = b.w.traffic.odo[0]
      b.run(8)
      if (b.w.traffic.odo[0] - o < 8) bad.push(`${name} ${id}: the cab stays`)
    }
  expect(bad).toEqual([])
}, 60000)
test('be there now in full traffic: cars at the stop make room', () => {
  const bad: string[] = []
  for (const id of ids) {
    const b = bench(3),
      w = b.w,
      T = w.traffic,
      pl = new Float64Array(2),
      V = city.visits!,
      vi = V.findIndex(d => d.show.some(s => s.id === id))
    if (V[vi].to) net.row(vi, Math.max(0, V[vi].show.find(s => s.id === id)!.t - 5), pl)
    else {
      const S = net.stops.find(s => s.visit === vi)!
      pl[0] = S.lane
      pl[1] = S.s
    }
    const S = { lane: pl[0], s: pl[1] }
    b.run(1)
    let c = 1
    for (let s = S.s - 24; s < Math.min(net.len[S.lane], S.s + 20); s += 6) {
      while (c < T.n && (T.truck[c] || T.kind[c] === 0)) c++
      if (c < T.n && T.mode[c] === 0 && s > 3 && T.fits(c, S.lane, s, 0.5)) {
        T.lift(c, 2)
        T.put(c, S.lane, s)
        c++
      }
    }
    const e = scene(b, id, 'full')
    if (e) bad.push(e)
  }
  expect(bad).toEqual([])
}, 60000)
test('be there now with slow files: the old picture stays 2 s at most, then the scene begins at its start', () => {
  const b = bench()
  b.run(3)
  b.r.loaded = () => false
  b.r.there('apple')
  let full = 0
  b.run(6, () => {
    if (b.r.ghost === 1) full++
  })
  expect(full / 60).toBeGreaterThan(1.8)
  expect(full / 60).toBeLessThan(2.2)
  expect(b.r.visit!.t).toBeGreaterThan(3.4)
  expect(b.r.visit!.t).toBeLessThan(4.3)
})
test('drive there: from every state, and the scene comes on arrival although it was seen before', () => {
  const bad: string[] = []
  states.forEach(([name, go], k) => {
    for (const id of [ids[(k * 5 + 1) % ids.length], ids[(k * 11 + 16) % ids.length]]) {
      const b = bench(k + 2)
      go(b)
      const V = city.visits!,
        def = V.find(d => d.show.some(s => s.id === id))!
      if (!b.r.bound(id)) {
        bad.push(`${name} ${id}: refused`)
        continue
      }
      let ok = false
      b.run(420, () => {
        const v = b.r.visit
        if (v && v.def === def && def.show[b.r.shown].id === id) return (ok = true)
      })
      if (!ok) bad.push(`${name} ${id}: no scene`)
    }
  })
  expect(bad).toEqual([])
}, 120000)
