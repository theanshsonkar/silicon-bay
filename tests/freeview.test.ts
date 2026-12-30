import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Baked } from '../tools/baked.ts'
import { NAMES, TALL, WIDE, along, ending } from '../tools/free-view.ts'
import { World } from '../src/sim/world.ts'
import { Net } from '../src/sim/net.ts'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { Show } from '../src/show/show.ts'
import { centroid } from '../src/sim/geom.ts'
const city = readMap('city')

test('free view: along the whole way of the camera at every company nothing that stands in the city is close before it, and the name is free (wide and upright pictures)', async () => {
  const B = await Baked.read(new URL('../city/blocks/', import.meta.url)),
    bad: string[] = []
  let places = 0
  for (const v of city.visits!)
    for (const [k, A] of [
      ['wide', WIDE],
      ['tall', TALL],
    ] as const) {
      const L = along(B, v, v[k], A, v.to ? 0.5 : 0.1),
        p = (x: number): string => `${Math.round(x * 100)} %`
      places += L.length
      L.forEach((q, i) => {
        const at = `${v.at} ${k} ${q.t.toFixed(1)} s (${q.id}): `,
          ends = i === 0 || i === L.length - 1
        if (q.near > (q.what === 'plot:spacex' ? 0.05 /* its own large standing letters */ : 0.03))
          bad.push(`${at}${q.what} takes ${p(q.near)} of the picture`)
        if (v.launch || v.to) return
        if (
          q.hidden >
          (i === 0 ? 0.13 /* the small olive tree on Anthropic's own roof before the N */ : ends ? 0.08 : 0.2)
        )
          bad.push(`${at}${p(q.hidden)} of the name behind ${q.by}`)
        if (ends && q.post > 0.012) bad.push(`${at}${p(q.post)} of the name's width behind ${q.by}`)
        if (i === 0 && q.card > 0.06) bad.push(`${at}${p(q.card)} of the name at the edge or under the card`)
        if (i === 0 && q.big > 0.11) bad.push(`${at}trees and lamps take ${p(q.big)} of the picture`)
        if (ends && q.inside < 0.97) bad.push(`${at}only ${p(q.inside)} of the name in the picture`)
      })
    }
  console.log(`${places} places looked from`)
  expect(bad).toEqual([])
}, 60000)
test('the picture at the end of every company: the whole name inside and beside the card, the company in the middle or a little left, no foreign building before more than a tenth (16:10 and 16:9)', async () => {
  const B = await Baked.read(new URL('../city/blocks/', import.meta.url)),
    bad: string[] = []
  let n = 0
  for (const v of city.visits!) {
    if (v.launch || v.to) continue
    for (const A of [1.6, 16 / 9])
      v.show.forEach((s, i) => {
        const b = city.buildings.find(b => b.id === s.id)!,
          c = centroid(b.outline),
          q = ending(B, v, i, v.wide, A, [c[0], c[1], b.height / 2]),
          [x0, x1, y0, y1] = q.name,
          at = `${s.id} ${A.toFixed(2)}: `
        n++
        expect(NAMES[s.id], s.id).toBeDefined()
        if (x0 < -0.97 || x1 > 0.97 || y0 < -0.95 || y1 > 0.95)
          bad.push(`${at}name ${q.name.map(x => x.toFixed(2))} is cut`)
        if (x1 > 0.36 && y0 < -0.1) bad.push(`${at}the card lies on the name`)
        if (q.middle < -0.3 || q.middle > 0.06) bad.push(`${at}middle at ${q.middle.toFixed(2)}`)
        if (q.foreign > 0.1) bad.push(`${at}${q.by} takes ${Math.round(q.foreign * 100)} %`)
      })
  }
  expect(n).toBeGreaterThan(30)
  expect(bad).toEqual([])
}, 60000)
test('free view: no car and no walker stands close before the camera or before the name while it starts, in three rounds with two cities; without the rule they do', () => {
  const net = new Net(city),
    solid = new Solid(city),
    run = (seed: number, rule: boolean, minutes: number): Map<string, number[]> => {
      const w = new World(city, { seed, net }),
        s = new Show(w),
        r = new Rig(w, solid, s.growth),
        out = new Map<string, number[]>()
      if (!rule) {
        w.room.step = () => {
          /* off */
        }
        w.people.gone.fill(0)
      }
      r.aspect = 16 / 9
      r.launch = q => s.forVisit(q)
      r.choose('seat')
      w.cab.park(2.4)
      for (let i = 0; i < 30 * 60 * minutes; i++) {
        w.step()
        s.step(1 / 30, r)
        r.update(1 / 30)
        const v = r.visit
        if (!v || v.def.to || v.t < 0.05) continue
        const n = city.visits!.indexOf(v.def)
        if (v.t > w.room.plans[n].until) continue
        const [c, m] = w.room.inside(n),
          q = out.get(v.def.at) ?? [0, 0, 0]
        q[0]++
        q[1] += c
        q[2] += m
        out.set(v.def.at, q)
      }
      if (rule) {
        console.log(`seed ${seed}: ${w.room.late} people had to be taken out of the picture`)
        expect(w.room.late).toBeLessThan(6)
      }
      return out
    }
  for (const seed of [1, 4]) {
    const m = run(seed, true, 23)
    expect(m.size).toBeGreaterThan(9)
    for (const [at, q] of m) {
      expect(q[1], `${at}: cars`).toBe(0)
      expect(q[2], `${at}: people`).toBe(0)
    }
  }
  let n = 0
  for (const q of run(1, false, 8).values()) n += q[1] + q[2]
  expect(n, 'the measurement sees them without the rule').toBeGreaterThan(50)
}, 60000)
