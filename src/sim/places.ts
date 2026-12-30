/** Works out from the plan where the cab passes each building, in which order, and where people gather. A new building in the data needs nothing else. */
import type { BuildingDef, P2 } from './mapformat.ts'
import { centroid, inPoly, lineAt, polyDist, project, wrap } from './geom.ts'
import { LANE, type Net } from './net.ts'
import { innerLanes, Router } from './route.ts'

/** Plots the cab shows to the visitor. A free plot is passed, too, and so is a startup that has just moved in: the ride is laid out by hand and gets a stop there later (city/visits.json). */
export const isPlace = (b: BuildingDef): boolean => b.kind === 'company' && b.state !== 'free' && !b.startup
const near = (b: BuildingDef, x: number, y: number, r: number): boolean => {
  const p = b.outline[0]
  return Math.abs(p[0] - x) < r && Math.abs(p[1] - y) < r
}

export function placeStops(net: Net): void {
  const m = net.map,
    places = m.buildings.filter(isPlace)
  if (!places.length) return
  const inner = innerLanes(net),
    trip = m.trip ? new Set(tripLanes(net)) : null
  net.tripLanes = trip ? tripLanes(net) : []
  for (const b of places) {
    const mid = centroid(b.outline),
      want = b.stop
    let best = 1e9,
      lane = -1,
      at = 0
    const road = want?.road ? net.roadIndex(want.road) : -1
    if (want?.road && road < 0) net.fault(`stop of "${b.id}" names the unknown road "${want.road}"`)
    for (const e of net.edges)
      for (const l of [e.laneF, e.laneB])
        if (l >= 0 && (road < 0 || e.road === road) && !(want?.side && (want.side === 'right') !== (l === e.laneF))) {
          const q = net.lines[l]
          for (let k = 0; k < net.segN[l]; k++) {
            const g = net.seg0[l] + k,
              a = net.segStart[g] + 2.4,
              z = net.segStop[g] - 2.6
            for (let s = a; s <= z; s += 1.5) {
              const p = lineAt(q, s)
              if (Math.abs(p[0] - mid[0]) > 80 || Math.abs(p[1] - mid[1]) > 80) continue
              let cost: number
              if (want?.at) cost = Math.hypot(p[0] - want.at[0], p[1] - want.at[1]) + (trip && !trip.has(l) ? 40 : 0)
              else {
                const d = polyDist(b.outline, p[0], p[1])
                if (d > 45) continue
                const right = Math.sin(p[3]) * (mid[0] - p[0]) - Math.cos(p[3]) * (mid[1] - p[1]) > 0,
                  along = Math.abs(Math.cos(p[3]) * (mid[0] - p[0]) + Math.sin(p[3]) * (mid[1] - p[1]))
                cost = d + along * 0.5 + (right ? 0 : 6) + (inner.has(l) ? 0 : 40) + (trip && !trip.has(l) ? 30 : 0)
                if (cost >= best) continue
                for (const o of places)
                  if (o !== b && near(o, p[0], p[1], 120)) {
                    let hid = false
                    for (let t = 0.1; t < 0.95 && !hid; t += 0.1)
                      hid = inPoly(o.outline, p[0] + (mid[0] - p[0]) * t, p[1] + (mid[1] - p[1]) * t)
                    if (hid) {
                      cost += 60
                      break
                    }
                  }
              }
              if (cost < best) {
                best = cost
                lane = l
                at = s
              }
            }
          }
        }
    if (lane < 0) {
      net.fault(`no street passes "${b.id}"`)
      continue
    }
    if (want?.at && best > 18) net.fault(`the stop of "${b.id}" is ${best.toFixed(0)} m away from any lane`)
    const visit = (net.map.visits ?? []).findIndex(v => v.at === b.id)
    net.stops.push({
      id: b.id,
      building: b.id,
      lane,
      s: at,
      halt: visit >= 0 ? !net.map.visits![visit].to : !net.map.visits && (want?.halt ?? false),
      visit,
    })
  }
}
/** Lanes under the drawn way of the cab, in its order. */
function tripLanes(net: Net): number[] {
  const t = net.map.trip!,
    o: number[] = []
  let run = -1,
    n = 0
  for (let i = 0; i < t.length; i++) {
    const a = t[(i + t.length - 1) % t.length],
      b = t[(i + 1) % t.length],
      h = Math.atan2(b[1] - a[1], b[0] - a[0])
    let best = 3.2,
      l = -1
    for (let k = 0; k < net.links; k++)
      if (net.kind[k] === LANE) {
        const q = net.lines[k],
          m = q.n >> 1
        if (Math.hypot(q.x[m] - t[i][0], q.y[m] - t[i][1]) > q.len / 2 + 5) continue
        const [s, d] = project(q, t[i][0], t[i][1])
        if (d < best && Math.abs(wrap(lineAt(q, s)[3] - h)) < 0.7) {
          best = d
          l = k
        }
      }
    if (l < 0) continue
    if (l === run) n++
    else {
      run = l
      n = 1
    }
    if (n === 3 && o[o.length - 1] !== l) o.push(l)
  }
  while (o.length > 1 && o[0] === o[o.length - 1]) o.pop()
  return o
}

export function planTour(net: Net): void {
  const R = new Router(net),
    S = net.stops,
    m = net.map
  if (!S.length) return
  // way points: lanes of the drawn way, or the given order of stops
  let W: { lane: number; s: number; stop: number }[] = []
  if (net.tripLanes.length) for (const l of net.tripLanes) W.push({ lane: l, s: 0, stop: -1 })
  else
    for (const id of m.tour ?? []) {
      const i = S.findIndex(s => s.id === id)
      if (i < 0) net.fault(`the tour names the unknown place "${id}"`)
      else W.push({ lane: S[i].lane, s: S[i].s, stop: i })
    }
  const left: number[] = []
  S.forEach((s, i) => {
    if (W.some(w => w.stop === i)) return
    const k = W.findIndex(w => w.stop < 0 && w.lane === s.lane)
    if (k < 0) {
      left.push(i)
      return
    }
    let j = k + 1
    while (j < W.length && W[j].lane === s.lane && W[j].stop >= 0 && W[j].s < s.s) j++
    W.splice(j, 0, { lane: s.lane, s: s.s, stop: i })
  })
  for (const i of left) {
    // cheapest detour
    const s = S[i]
    if (!W.length) {
      W.push({ lane: s.lane, s: s.s, stop: i })
      continue
    }
    let best = 1e12,
      at = 0
    for (let k = 0; k < W.length; k++) {
      const a = W[k],
        b = W[(k + 1) % W.length],
        d0 = R.find(a.lane, a.s, b.lane, b.s),
        d1 = R.find(a.lane, a.s, s.lane, s.s),
        d2 = R.find(s.lane, s.s, b.lane, b.s)
      if (d1 < 0 || d2 < 0) continue
      const c = d1 + d2 - Math.max(0, d0)
      if (c < best) {
        best = c
        at = k + 1
      }
    }
    if (best > 1e11) {
      net.fault(`the cab cannot reach "${s.id}"`)
      continue
    }
    W.splice(at, 0, { lane: s.lane, s: s.s, stop: i })
  }
  const links: number[] = [],
    order: number[] = [],
    at: number[] = []
  W = W.filter(w => w.lane >= 0)
  links.push(W[0].lane)
  let pos = W[0]
  if (W[0].stop >= 0) {
    order.push(W[0].stop)
    at.push(0)
  }
  for (let k = 1; k <= W.length; k++) {
    const w = W[k % W.length]
    if (w.lane === pos.lane && w.s >= pos.s) {
      /* same lane further on */
    } else {
      if (R.find(pos.lane, pos.s, w.lane, w.s) < 0) {
        net.fault(
          `the cab's way is broken before ${w.stop >= 0 ? `"${S[w.stop].id}"` : `road "${net.roads[net.edges[net.owner[w.lane]].road].def.id}"`}`,
        )
        continue
      }
      for (let i = 0; i < R.count; i++) links.push(R.out[i])
    }
    if (k < W.length && w.stop >= 0) {
      order.push(w.stop)
      at.push(links.length - 1)
    }
    pos = w
  }
  if (links.length > 1 && links[links.length - 1] === links[0]) links.pop()
  else if (links.length > 1) net.fault('the way of the cab is not closed')
  net.tour = { links: Int32Array.from(links), stops: Int32Array.from(order), at: Int32Array.from(at) }
}

export function placeSpots(net: Net): void {
  const m = net.map
  if (m.spots) {
    net.spots = m.spots
    return
  }
  const free = (x: number, y: number): boolean =>
    net.field.at(x, y) < -3.7 &&
    !m.trees.some(t => Math.abs(t.at[0] - x) < 1.8 && Math.abs(t.at[1] - y) < 1.8) &&
    !m.buildings.some(b => near(b, x, y, 120) && polyDist(b.outline, x, y) < 1.5) &&
    !m.water.some(w => polyDist(w, x, y) < 1.5)
  net.stops.forEach(s => {
    const look = centroid(m.buildings.find(b => b.id === s.building)!.outline),
      l = net.lines[s.lane]
    for (const ds of [-7, 6]) {
      const q = lineAt(l, s.s + ds)
      for (let o = 4; o < 14; o += 0.5) {
        const x = q[0] + Math.sin(q[3]) * o,
          y = q[1] - Math.cos(q[3]) * o
        if (free(x, y)) {
          net.spots.push({ at: [x, y], n: 3 + ((net.spots.length * 7) % 4), looks: look as P2 })
          break
        }
      }
    }
  })
}
