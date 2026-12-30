import type { MapFile } from './mapformat.ts'
import { inPoly, polyDist } from './geom.ts'
import { innerLanes } from './route.ts'
import { LANE, LOOP, Net, type Fault } from './net.ts'

/** Looks for everything that would break driving or walking. hard = must be mended, else a hint. */
export function checkMap(m: MapFile, net = new Net(m)): Fault[] {
  const f: Fault[] = [...net.faults],
    add = (text: string, hard = true): void => {
      f.push({ hard, text })
    }
  const lanes: number[] = []
  for (let i = 0; i < net.links; i++) if (net.kind[i] === LANE) lanes.push(i)
  const name = (l: number): string => {
    const e = net.edges[net.owner[l]]
    return `"${net.roads[e.road].def.id}" between ${net.jname(e.from)} and ${net.jname(e.to)}`
  }
  // from every lane every other lane must be reachable
  const all = innerLanes(net, true),
    lost = [...new Set(lanes.filter(l => !all.has(l)).map(name))]
  for (const t of lost.slice(0, 6)) add(`street ${t} is cut off: not every lane leads there and back`)
  if (lost.length > 6) add(`... and ${lost.length - 6} more streets are cut off`)
  for (const l of lanes)
    for (let k = 1; k < net.cnt[l]; k++)
      if (Math.abs(net.H[net.off[l] + k] - net.H[net.off[l] + k - 1]) > 0.25) {
        add(`sharp kink on ${name(l)}`)
        break
      }
  for (const l of lanes) {
    const n = net.next[l].length
    if (!n && !(net.laneGate[l] & 2)) add(`lane on ${name(l)} leads nowhere`)
  }
  for (const g of m.gates) if (net.roadIndex(g.road) < 0) add(`gate on the unknown road "${g.road}"`)
  // joints: the end of each link is the start of the next
  for (let i = 0; i < net.links; i++)
    for (const n of net.next[i]) {
      const a = net.off[i] + net.cnt[i] - 1,
        b = net.off[n]
      if (Math.hypot(net.X[a] - net.X[b], net.Y[a] - net.Y[b]) > 0.1 || Math.abs(net.Z[a] - net.Z[b]) > 0.3)
        add(`gap between two pieces of way near ${net.X[a].toFixed(0)}, ${net.Y[a].toFixed(0)}`)
    }
  // inside the city the turning loops do not count
  {
    const inn = innerLanes(net)
    for (const s of net.stops)
      if (!inn.has(s.lane)) add(`the cab must leave the city to reach or to leave the stop "${s.id}"`, false)
  }
  // lanes: on the road, dry, not through houses
  for (let i = 0; i < net.links; i++)
    if (net.kind[i] !== LOOP)
      for (let k = 0; k < net.cnt[i]; k += 4) {
        const o = net.off[i] + k,
          x = net.X[o],
          y = net.Y[o]
        if (net.field.at(x, y) < 1.2) {
          add(`way comes ${net.field.at(x, y).toFixed(1)} m close to the kerb near ${x.toFixed(0)}, ${y.toFixed(0)}`)
          break
        }
        const b = m.buildings.find(
          b => Math.abs(b.outline[0][0] - x) + Math.abs(b.outline[0][1] - y) < 140 && polyDist(b.outline, x, y) < 1.3,
        )
        if (b) {
          add(`building "${b.id}" stands on the way near ${x.toFixed(0)}, ${y.toFixed(0)}`)
          break
        }
        if (
          net.Z[o] < 0.5 &&
          m.water.some(w => polyDist(w, x, y) < -1) &&
          !(net.kind[i] === LANE && net.roads[net.edges[net.owner[i]].road].def.points.some(p => (p[2] ?? 0) > 0.5))
        ) {
          add(`way runs through water near ${x.toFixed(0)}, ${y.toFixed(0)}`)
          break
        }
      }
  m.trees.forEach((t, i) => {
    if (net.field.at(t.at[0], t.at[1]) > -0.4)
      add(`tree ${i} stands on the road near ${t.at.map(v => v.toFixed(0)).join(', ')}`)
  })
  // pavements
  const deep = new Map<string, number>()
  const near = (x: number, y: number): boolean => m.area.length > 2 && !inPoly(m.area, x, y)
  net.walks.forEach(w => {
    if (w.kind === 2) return
    let bad = '',
      bx = 0,
      by = 0
    for (let k = 0; k < w.line.n; k += 2) {
      const x = w.line.x[k],
        y = w.line.y[k],
        d = net.field.at(x, y)
      if (near(x, y)) continue
      const b = m.buildings.find(
        b => Math.abs(b.outline[0][0] - x) + Math.abs(b.outline[0][1] - y) < 140 && inPoly(b.outline, x, y),
      )
      if (d > -0.15) bad = 'runs on the road'
      else if (d < -3.2) bad = 'leaves the pavement'
      else if (b && b.kind !== 'company') bad = `runs through building "${b.id}"`
      else if (b) {
        const q = -polyDist(b.outline, x, y)
        if (q > (deep.get(b.id) ?? 0.2)) deep.set(b.id, q)
      }
      if (bad) {
        bx = x
        by = y
        break
      }
    }
    if (bad) add(`pavement ${bad} near ${bx.toFixed(0)}, ${by.toFixed(0)}`)
  })
  for (const [b, q] of deep)
    add(
      `the plot of "${b}" covers the pavement's walking line by up to ${q.toFixed(1)} m; keep its walls off it`,
      false,
    )
  for (const s of net.spots) {
    if (net.field.at(s.at[0], s.at[1]) > -0.5)
      add(`group of people stands on the road at ${s.at.map(v => v.toFixed(0)).join(', ')}`)
    if (m.buildings.some(b => inPoly(b.outline, s.at[0], s.at[1])))
      add(`group of people stands inside a building at ${s.at.map(v => v.toFixed(0)).join(', ')}`)
  }
  net.stops.forEach((s, i) => {
    if (!net.tour.stops.includes(i)) add(`the tour does not pass "${s.id}"`)
  })
  for (const b of m.buildings) {
    if (b.card?.link && !/^https:\/\//.test(b.card.link)) add(`the link of "${b.id}" is not a https address`)
  }
  const ids = new Set<string>()
  for (const p of net.pieces) {
    if (ids.has(p.id)) add(`road piece id "${p.id}" is used twice`)
    ids.add(p.id)
  }
  return f
}
