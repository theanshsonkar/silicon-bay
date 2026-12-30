import type { GateDef, MapFile, P2, P3, RoadDef, SpotDef, ZebraDef } from './mapformat.ts'
import {
  boxesTouch,
  clamp,
  headingAt,
  lineAt,
  linePoints,
  nodeHeading,
  offsetLine,
  project,
  resample,
  smoothPoints,
  wrap,
  type Line,
  polyDist,
} from './geom.ts'
import { boundsOf, Field } from './field.ts'
import { placeSpots, placeStops, planTour } from './places.ts'

/** The map, worked out for driving and walking. Built once at the start; only plain numbers in typed arrays are read afterwards. */
export interface Road {
  def: RoadDef
  line: Line
  piece0: number
  pieces: number
  /** metres of one piece, and metres of the first one that are not there any more (a road that was made shorter keeps the names of its pieces) */ each: number
  cut: number
}
export interface Edge {
  road: number
  line: Line
  from: number
  to: number
  trimA: number
  trimB: number
  laneF: number
  laneB: number
  s0: number
}
/** One leg of a junction. a: the edge starts here, else it ends here. */
export interface Arm {
  edge: number
  a: boolean
  heading: number
  trim: number
  zebra: number
}
export interface Junction {
  id: string
  at: P2
  arms: Arm[]
  conns: number[]
  clash: Uint8Array
}
export interface Piece {
  id: string
  road: number
  index: number
  at: P3
  heading: number
  len: number
}
export interface Zebra {
  def: ZebraDef
  edge: number
  s: number
  line: Line
  ends: [number, number]
}
export interface Stop {
  id: string
  building: string
  lane: number
  s: number
  halt: boolean
  /** index in map.visits, or -1 */ visit: number
}
/** The cab's closed way over links, and where on it each stop lies. */
export interface Tour {
  links: Int32Array
  stops: Int32Array
  at: Int32Array
}
export interface Fault {
  hard: boolean
  text: string
}

export const LANE = 0,
  CONN = 1,
  LOOP = 2,
  STEP = 0.5
/** The longest vehicle that may be used: half length, half width */
export const MAXL = 3.2,
  MAXW = 1.15
const CLEAR = 2.8,
  LATERAL = 2.6,
  BRAKE = 2,
  SOFT = 3.05 // SOFT: sideways pull the cab allows itself in a bend

/** Half width of the deck of a raised road at s, right (+1) or left (-1) of its line. */
export function deckHalf(r: { def: MapFile['roads'][0]; line: Line }, s: number, side: number): number {
  const d = r.def.deck,
    w = r.def.width / 2
  if (!d) return w + 1.6
  const [x, y, , h] = lineAt(r.line, s),
    nx = Math.sin(h) * side,
    ny = -Math.cos(h) * side
  let best = w
  for (let i = 0; i < d.length; i++) {
    const a = d[i],
      b = d[(i + 1) % d.length],
      ex = b[0] - a[0],
      ey = b[1] - a[1],
      D = nx * ey - ny * ex
    if (Math.abs(D) < 1e-9) continue
    const t = ((a[0] - x) * ey - (a[1] - y) * ex) / D,
      u = ((a[0] - x) * ny - (a[1] - y) * nx) / D
    if (t > 0 && t < 14 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.max(best, t)
  }
  return best
}
export class Net {
  readonly map: MapFile
  readonly faults: Fault[] = []
  /** roads with a height of their own (bridges) */ raised: {
    line: Line
    reach: Float64Array
    x0: number
    y0: number
    x1: number
    y1: number
  }[] = []
  /** Height of the road surface at a place. The one truth for wheels, feet, cameras and for what is drawn. */
  height(x: number, y: number): number {
    for (const r of this.raised) {
      if (x < r.x0 || x > r.x1 || y < r.y0 - 0.01 || y > r.y1 + 0.01) continue
      const l = r.line
      let b = 1e9,
        k = 0
      for (let i = 0; i < l.n; i += 6) {
        const d = (l.x[i] - x) ** 2 + (l.y[i] - y) ** 2
        if (d < b) {
          b = d
          k = i
        }
      }
      for (let i = Math.max(0, k - 6), e = Math.min(l.n - 1, k + 6); i <= e; i++) {
        const d = (l.x[i] - x) ** 2 + (l.y[i] - y) ** 2
        if (d < b) {
          b = d
          k = i
        }
      }
      if (b > (r.reach[k] + 0.02) ** 2) continue
      for (let i = Math.max(0, k - 1); i <= Math.min(l.n - 2, k); i++) {
        const ux = l.x[i + 1] - l.x[i],
          uy = l.y[i + 1] - l.y[i],
          t = ((x - l.x[i]) * ux + (y - l.y[i]) * uy) / (ux * ux + uy * uy || 1)
        if (t >= -1e-6 && t <= 1 + 1e-6) return l.z[i] + (l.z[i + 1] - l.z[i]) * t
      }
      return l.z[k]
    }
    return 0
  }
  roads: Road[] = []
  edges: Edge[] = []
  junctions: Junction[] = []
  pieces: Piece[] = []
  zebras: Zebra[] = []
  stops: Stop[] = []
  field: Field
  /** Where the cab is at metre t of a visit that goes along a row of small companies: lane and metres on it, false = outside the round. The row begins 14 m before its stop. */
  row(visit: number, t: number, out: Float64Array): boolean {
    const k = this.stops.findIndex(s => s.visit === visit),
      L = this.tour.links
    if (k < 0 || !L.length) return false
    const S = this.stops[k]
    let i = this.tour.at[this.tour.stops.indexOf(k)],
      s = S.s - 14 + t
    if (L[i] !== S.lane) i = L.indexOf(S.lane)
    if (i < 0) return false
    for (let n = 0; n < L.length; n++) {
      if (s < 0) {
        i = (i - 1 + L.length) % L.length
        s += this.len[L[i]]
      } else if (s > this.len[L[i]]) {
        s -= this.len[L[i]]
        i = (i + 1) % L.length
      } else {
        out[0] = L[i]
        out[1] = s
        return true
      }
    }
    return false
  }
  /** loops that are a real turning circle: seen, and good for the visitor too */ readonly open = new Set<number>()
  tour: Tour = { links: new Int32Array(0), stops: new Int32Array(0), at: new Int32Array(0) }
  spots: SpotDef[] = []
  /** lanes under the drawn way of the cab, in its order */ tripLanes: number[] = []
  // links = lanes and the curves through junctions
  links = 0
  lines: Line[] = []
  kind: number[] = []
  owner: number[] = []
  fromLane: number[] = []
  toLane: number[] = []
  next: number[][] = []
  off!: Int32Array
  cnt!: Int32Array
  len!: Float64Array
  step!: Float64Array
  X!: Float32Array
  Y!: Float32Array
  Z!: Float32Array
  H!: Float32Array
  V!: Float32Array
  /** the same table for the cab, softer in bends */ C!: Float32Array
  PC!: Int16Array
  // stretches of a lane between two places where a car may have to wait
  seg0!: Int32Array
  segN!: Int32Array
  segLane!: Int32Array
  segStart!: Float64Array
  segStop!: Float64Array
  /** what waits at the end of a stretch: 0 zebra, 1 junction, 2 edge of the city */
  gateKind!: Uint8Array
  gateZebra!: Int32Array
  /** zebras on every lane: number, middle in metres along the lane */ zebrasOn: { z: number; at: number }[][] = []
  exitZebra!: Int32Array
  laneGate!: Uint8Array
  junctionOf!: Int32Array
  connLocal!: Int32Array
  // walking
  walks: { kind: number; line: Line; a: number; b: number; zebra: number; half: number }[] = []
  nodes: { x: number; y: number; walks: number[] }[] = []

  constructor(map: MapFile) {
    this.map = map
    this.field = new Field([0, 0, 1, 1])
    this.makeRoads()
    this.makeEdges()
    this.makeLinks()
    this.makeZebras()
    this.flatten()
    this.makeClashes()
    this.makeWalks()
    placeStops(this)
    planTour(this)
    placeSpots(this)
  }
  fault(text: string, hard = true): void {
    this.faults.push({ hard, text })
  }

  private makeRoads(): void {
    const m = this.map,
      seen = new Set<string>()
    for (const def of m.roads) {
      if (seen.has(def.id)) this.fault(`road id "${def.id}" is used twice`)
      seen.add(def.id)
      let p = def.smooth ? smoothPoints(def.points, !!def.closed) : def.points
      if (def.closed && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 0.01) p = [...p, p[0]]
      if (p.length < 2) {
        this.fault(`road "${def.id}" has fewer than two points`)
        continue
      }
      const line = resample(def.deck ? p : soften(p, !!def.closed), STEP),
        was = def.was ?? line.len,
        each = was / Math.max(1, Math.round(was / m.defaults.piece)),
        s0 = def.s0 ?? 0,
        first = Math.floor(s0 / each + 1e-6),
        k = def.was
          ? Math.max(1, Math.ceil((s0 + line.len) / each - 1e-3) - first)
          : Math.max(1, Math.round(line.len / each)),
        cut = s0 - first * each,
        r: Road = { def, line, piece0: this.pieces.length, pieces: k, each, cut }
      for (let i = 0; i < k; i++) {
        const a = Math.max(0, i * each - cut),
          b = Math.min(line.len, (i + 1) * each - cut),
          q = lineAt(line, (a + b) / 2)
        this.pieces.push({
          id: `${def.id}:${String(first + i).padStart(2, '0')}`,
          road: this.roads.length,
          index: i,
          at: [q[0], q[1], q[2]],
          heading: q[3],
          len: b - a,
        })
      }
      this.roads.push(r)
    }
    const b = boundsOf(this.roads.map(r => linePoints(r.line).map(p => [p[0], p[1]] as P2)))
    this.raised = this.roads
      .filter(r => r.line.z.some(z => z > 0.02))
      .map(r => {
        const l = r.line
        let a = 1e9,
          b = 1e9,
          c = -1e9,
          d = -1e9
        for (let i = 0; i < l.n; i++) {
          a = Math.min(a, l.x[i])
          b = Math.min(b, l.y[i])
          c = Math.max(c, l.x[i])
          d = Math.max(d, l.y[i])
        }
        const reach = Float64Array.from({ length: l.n }, (_, i) =>
            Math.max(deckHalf(r, i * l.step, 1), deckHalf(r, i * l.step, -1)),
          ),
          w = Math.max(...reach)
        return { line: l, reach, x0: a - w, y0: b, x1: c + w, y1: d }
      })
    for (const g of m.gates)
      if (g.turn) {
        const [x, y] = g.turn.at,
          r = g.turn.outer
        b[0] = Math.min(b[0], x - r)
        b[1] = Math.min(b[1], y - r)
        b[2] = Math.max(b[2], x + r)
        b[3] = Math.max(b[3], y + r)
      }
    this.field = new Field([b[0] - 14, b[1] - 14, b[2] + 14, b[3] + 14])
    for (const r of this.roads) this.field.addRoad(r.line, r.def.width / 2, s => this.pieceOn(r, s))
    // where a road leaves the picture its surface goes on a little, so that nobody drives off its end
    for (const g of m.gates) {
      const r = this.roads.find(r => r.def.id === g.road)
      if (!r) continue
      const l = r.line,
        e = g.end === 'end',
        i = e ? l.n - 1 : 0,
        h = nodeHeading(l, i) + (e ? 0 : Math.PI),
        on = g.turn ? 3 : 11,
        c = Math.cos(h) * on,
        q = Math.sin(h) * on,
        x = resample(
          [
            [l.x[i], l.y[i], l.z[i]],
            [l.x[i] + c, l.y[i] + q, l.z[i]],
          ],
          0.5,
        )
      this.field.addRoad(x, r.def.width / 2, () => this.pieceOn(r, e ? l.len : 0))
      if (g.turn)
        this.field.addCircle(g.turn.at[0], g.turn.at[1], g.turn.island, g.turn.outer, this.pieceOn(r, e ? l.len : 0))
    }
    for (const b of m.bays ?? []) this.field.addBay(b)
    this.field.finish()
  }
  pieceOn(r: Road, s: number): number {
    return r.piece0 + clamp(Math.floor((s + r.cut) / r.each), 0, r.pieces - 1)
  }
  roadIndex(id: string): number {
    return this.roads.findIndex(r => r.def.id === id)
  }

  private makeEdges(): void {
    const cuts: { s: number; j: number; end: number }[][] = this.roads.map(() => [])
    this.map.junctions.forEach((def, j) => {
      this.junctions.push({ id: def.id, at: def.at, arms: [], conns: [], clash: new Uint8Array(0) })
      for (const id of def.roads) {
        const r = this.roadIndex(id)
        if (r < 0) {
          this.fault(`junction "${def.id}" names the unknown road "${id}"`)
          continue
        }
        const l = this.roads[r].line
        let [s, d] = project(l, def.at[0], def.at[1])
        if (d > 13) this.fault(`road "${id}" passes ${d.toFixed(1)} m away from its junction "${def.id}"`)
        let end = 0
        if (!this.roads[r].def.closed) {
          if (s < 14) {
            s = 0
            end = 1
          } else if (l.len - s < 14) {
            s = l.len
            end = 2
          }
        }
        cuts[r].push({ s, j, end })
      }
    })
    this.roads.forEach((r, ri) => {
      const l = r.line,
        c = cuts[ri].sort((a, b) => a.s - b.s),
        closed = !!r.def.closed
      const gate = (e: 'start' | 'end'): boolean => this.map.gates.some(g => g.road === r.def.id && g.end === e)
      const part = (s0: number, s1: number, from: number, to: number): void => {
        const n = Math.max(2, Math.ceil((s1 - s0) / STEP) + 1),
          p: P3[] = []
        for (let i = 0; i < n; i++) {
          let s = s0 + ((s1 - s0) * i) / (n - 1)
          if (closed && s > l.len) s -= l.len
          const q = lineAt(l, s)
          p.push([q[0], q[1], q[2]])
        }
        this.edges.push({ road: ri, line: resample(p, STEP), from, to, trimA: 0, trimB: 0, laneF: -1, laneB: -1, s0 })
      }
      if (closed) {
        if (!c.length) {
          this.fault(`ring road "${r.def.id}" has no junction`)
          return
        }
        for (let i = 0; i < c.length; i++)
          part(c[i].s, i + 1 < c.length ? c[i + 1].s : c[0].s + l.len, c[i].j, c[(i + 1) % c.length].j)
        return
      }
      if (!c.some(q => q.end === 1)) {
        if (!gate('start')) this.fault(`the start of road "${r.def.id}" ends nowhere (no junction, no gate)`)
        c.unshift({ s: 0, j: -1, end: 1 })
      } else if (gate('start')) this.fault(`the start of road "${r.def.id}" is a gate and a junction at once`)
      if (!c.some(q => q.end === 2)) {
        if (!gate('end')) this.fault(`the end of road "${r.def.id}" ends nowhere (no junction, no gate)`)
        c.push({ s: l.len, j: -1, end: 2 })
      } else if (gate('end')) this.fault(`the end of road "${r.def.id}" is a gate and a junction at once`)
      for (let i = 0; i + 1 < c.length; i++) part(c[i].s, c[i + 1].s, c[i].j, c[i + 1].j)
    })
    this.edges.forEach((e, i) => {
      if (e.from >= 0) this.junctions[e.from].arms.push({ edge: i, a: true, heading: 0, trim: 0, zebra: -1 })
      if (e.to >= 0) this.junctions[e.to].arms.push({ edge: i, a: false, heading: 0, trim: 0, zebra: -1 })
    })
    for (const j of this.junctions) {
      if (j.arms.length < 2) this.fault(`junction "${j.id}" joins fewer than two roads`)
      for (const A of j.arms) {
        const ea = this.edges[A.edge],
          w = this.roads[ea.road].def.width / 2,
          max = ea.line.len * (ea.from === ea.to ? 0.45 : 0.8)
        let t = 3
        for (; t < max; t += 0.5) {
          const q = this.armAt(A, t)
          let ok = true
          for (const B of j.arms)
            if (ok && B !== A) {
              const eb = this.edges[B.edge],
                r = this.roads[eb.road].def.width / 2 + CLEAR,
                reach = Math.min(45, eb.line.len * (eb === ea ? 0.4 : 0.9))
              for (const sd of [-1, 1])
                for (let u = 0; u <= reach && ok; u += 1) {
                  const p = this.armAt(B, u)
                  if (Math.hypot(q[0] - Math.sin(q[3]) * w * sd - p[0], q[1] + Math.cos(q[3]) * w * sd - p[1]) < r)
                    ok = false
                }
            }
          // the kerb must be back at its normal place here, else the pavement has no start (narrow wedges between two roads are asphalt)
          const o = w + this.map.defaults.walkLine
          for (const sd of [-1, 1])
            if (
              ok &&
              j.arms.length > 2 &&
              this.field.at(q[0] - Math.sin(q[3]) * o * sd, q[1] + Math.cos(q[3]) * o * sd) > -0.65
            )
              ok = false
          if (ok) break
        }
        A.trim = t
        const q = this.armAt(A, t)
        A.heading = q[3]
        if (A.a) ea.trimA = t
        else ea.trimB = t
      }
      j.arms.sort((a, b) => a.heading - b.heading)
    }
    for (const e of this.edges) {
      const free = e.line.len - e.trimA - e.trimB
      if (free < 2) {
        this.fault(
          `road "${this.roads[e.road].def.id}" is too short between ${this.jname(e.from)} and ${this.jname(e.to)} (${free.toFixed(1)} m left)`,
        )
        const k = Math.max(0, e.line.len - 2) / (e.trimA + e.trimB)
        e.trimA *= k
        e.trimB *= k
      }
    }
  }
  jname(j: number): string {
    return j < 0 ? 'the edge of the city' : `junction "${this.junctions[j].id}"`
  }
  /** Place on a junction leg, t metres away from the junction; heading points away from it. */
  armAt(a: Arm, t: number): [number, number, number, number] {
    const l = this.edges[a.edge].line,
      q = lineAt(l, a.a ? t : l.len - t)
    if (!a.a) q[3] = wrap(q[3] + Math.PI)
    return q
  }

  /** the turning circle at the end of this road that lies near this place */
  private turnAt(road: number, x: number, y: number): GateDef['turn'] {
    const id = this.roads[road].def.id
    return this.map.gates.find(
      g => g.road === id && g.turn && Math.hypot(g.turn.at[0] - x, g.turn.at[1] - y) < g.turn.outer + 12,
    )?.turn
  }
  private addLink(kind: number, owner: number, line: Line, a = -1, b = -1): number {
    this.lines.push(line)
    this.kind.push(kind)
    this.owner.push(owner)
    this.fromLane.push(a)
    this.toLane.push(b)
    this.next.push([])
    return this.links++
  }
  private makeLinks(): void {
    this.edges.forEach((e, i) => {
      const d = this.roads[e.road].def,
        [f, b] = d.lanes ?? [1, 1],
        q = f && b ? d.width / 4 : 0
      if (f) e.laneF = this.addLink(LANE, i, offsetLine(e.line, e.trimA, e.line.len - e.trimB, q))
      if (b) e.laneB = this.addLink(LANE, i, offsetLine(e.line, e.line.len - e.trimB, e.trimA, q))
    })
    // outside the visible city the road ends in a hidden turning loop, so nobody has to appear or vanish
    this.edges.forEach((e, i) => {
      for (const end of [0, 1])
        if ((end ? e.to : e.from) < 0) {
          const a = end ? e.laneF : e.laneB,
            b = end ? e.laneB : e.laneF
          if (a < 0 || b < 0) {
            this.fault(`one-way road "${this.roads[e.road].def.id}" cannot leave the city`)
            continue
          }
          const l = this.lines[a],
            n = l.n - 1,
            h = nodeHeading(l, n),
            q = Math.hypot(this.lines[b].x[0] - l.x[n], this.lines[b].y[0] - l.y[n]) / 2,
            c = Math.cos(h),
            s = Math.sin(h)
          const turn = this.turnAt(e.road, l.x[n], l.y[n]),
            T = turn
              ? ((x: number, y: number, r: number): number[][] => {
                  const u = c * x + s * y,
                    v = c * y - s * x,
                    m = [[0, 0]]
                  for (let a = -120; a <= 120.1; a += 15)
                    m.push([u + r * Math.cos((a * Math.PI) / 180), v + r * Math.sin((a * Math.PI) / 180)])
                  m.push([0, 2 * q])
                  return m
                })(turn.at[0] - l.x[n], turn.at[1] - l.y[n], turn.r)
              : null
          const p = (
            T ?? [
              [0, 0],
              [3, 0],
              [6, 0],
              [13, q - 6.5],
              [19, q - 7.5],
              [25, q - 5],
              [27.5, q],
              [25, q + 5],
              [19, q + 7.5],
              [13, q + 6.5],
              [6, 2 * q],
              [3, 2 * q],
              [0, 2 * q],
            ]
          ).map(([u, v]) => [l.x[n] + c * u - s * v, l.y[n] + s * u + c * v, l.z[n]] as P3)
          const k = this.addLink(LOOP, i, resample(smoothPoints(p, false), STEP), a, b)
          if (turn) this.open.add(k)
          this.next[a].push(k)
          this.next[k].push(b)
        }
    })
    this.junctions.forEach((j, ji) => {
      for (const A of j.arms) {
        const a = A.a ? this.edges[A.edge].laneB : this.edges[A.edge].laneF
        if (a < 0) continue
        const found: { b: number; line: Line; r: number; turn: number }[] = []
        for (const B of j.arms)
          if (B !== A) {
            const b = B.a ? this.edges[B.edge].laneF : this.edges[B.edge].laneB
            if (b < 0) continue
            const la = this.lines[a],
              lb = this.lines[b],
              line = this.offKerb(curve(la, lb)),
              turn = wrap(nodeHeading(lb, 0) - nodeHeading(la, la.n - 1))
            found.push({ b, line, r: tightest(line), turn })
          }
        const good = found.filter(f => f.r > 3.6 && Math.abs(f.turn) < 2.6),
          use = good.length ? good : found.sort((p, q) => q.r - p.r).slice(0, 1)
        for (const f of use) {
          if (f.r < 3.2) this.fault(`curve at junction "${j.id}" is too tight (${f.r.toFixed(1)} m)`)
          const c = this.addLink(CONN, ji, f.line, a, f.b)
          this.next[a].push(c)
          this.next[c].push(f.b)
          j.conns.push(c)
        }
        if (!use.length)
          this.fault(
            `no way out of junction "${j.id}" for the lane coming from road "${this.roads[this.edges[A.edge].road].def.id}"`,
          )
      }
      for (const B of j.arms) {
        const b = B.a ? this.edges[B.edge].laneF : this.edges[B.edge].laneB
        if (b >= 0 && !j.conns.some(c => this.toLane[c] === b))
          this.fault(`nobody can reach road "${this.roads[this.edges[B.edge].road].def.id}" from junction "${j.id}"`)
      }
    })
  }

  private makeZebras(): void {
    this.map.zebras.forEach(def => {
      const r = this.roadIndex(def.road)
      if (r < 0) {
        this.fault(`zebra "${def.id}" names the unknown road "${def.road}"`)
        return
      }
      let best = -1,
        bs = 0,
        bd = 9
      this.edges.forEach((e, i) => {
        if (e.road === r) {
          const [s, d] = project(e.line, def.at[0], def.at[1])
          if (d < bd) {
            bd = d
            best = i
            bs = s
          }
        }
      })
      if (best < 0) {
        this.fault(`zebra "${def.id}" lies beside its road "${def.road}"`)
        return
      }
      const e = this.edges[best],
        h = def.width / 2,
        a = bs - h - e.trimA,
        b = e.line.len - e.trimB - bs - h
      if (a < -0.05 || b < -0.05) this.fault(`zebra "${def.id}" lies inside ${this.jname(a < b ? e.from : e.to)}`)
      const q = lineAt(e.line, bs),
        w = this.roads[r].def.width / 2
      this.zebras.push({
        def,
        edge: best,
        s: bs,
        line: resample(
          [
            [q[0] + Math.sin(q[3]) * w, q[1] - Math.cos(q[3]) * w, q[2]],
            [q[0] - Math.sin(q[3]) * w, q[1] + Math.cos(q[3]) * w, q[2]],
          ],
          STEP,
        ),
        ends: [-1, -1],
      })
      const near = (ji: number, start: boolean): void => {
        if (ji >= 0)
          for (const A of this.junctions[ji].arms)
            if (A.edge === best && A.a === start) A.zebra = this.zebras.length - 1
      }
      if (e.from >= 0 && a < 5 && a <= b) near(e.from, true)
      else if (e.to >= 0 && b < 5) near(e.to, false)
    })
  }

  /** metres of all lanes together */ get lanes(): number {
    let t = 0
    for (let l = 0; l < this.links; l++) if (this.kind[l] === LANE) t += this.len[l]
    return t
  }
  private flatten(): void {
    const n = this.links
    let total = 0
    this.off = new Int32Array(n)
    this.cnt = new Int32Array(n)
    this.len = new Float64Array(n)
    this.step = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      this.off[i] = total
      this.cnt[i] = this.lines[i].n
      this.len[i] = this.lines[i].len
      this.step[i] = this.lines[i].step
      total += this.lines[i].n
    }
    this.X = new Float32Array(total)
    this.Y = new Float32Array(total)
    this.Z = new Float32Array(total)
    this.H = new Float32Array(total)
    this.V = new Float32Array(total)
    this.C = new Float32Array(total)
    this.PC = new Int16Array(total)
    for (let i = 0; i < n; i++) {
      const l = this.lines[i],
        o = this.off[i],
        e = this.kind[i] === LANE ? this.edges[this.owner[i]] : null,
        r = e ? this.roads[e.road] : null
      let h = nodeHeading(l, 0)
      const speed = r ? (r.def.speed ?? this.map.defaults.speed) : this.map.defaults.speed
      for (let k = 0; k < l.n; k++) {
        h += wrap(nodeHeading(l, k) - h)
        this.X[o + k] = l.x[k]
        this.Y[o + k] = l.y[k]
        this.Z[o + k] = l.z[k] = this.height(l.x[k], l.y[k])
        this.H[o + k] = h
        const s = k * l.step,
          near = (r: number): number => {
            let m = 0
            for (let e = s - r; e < s + r + 0.01; e += 0.5)
              m = Math.max(
                m,
                Math.abs(wrap(headingAt(l, e + 0.75) - headingAt(l, e - 0.75))) / Math.min(1.5, Math.max(0.5, l.len)),
              )
            return m
          },
          c = Math.abs(wrap(headingAt(l, s + 1.5) - headingAt(l, s - 1.5))) / Math.min(3, Math.max(1, l.len)),
          cc = (c + near(1)) / 2
        this.V[o + k] = Math.min(speed, Math.sqrt(LATERAL / Math.max(c, 1e-4)))
        this.C[o + k] = Math.min(speed, Math.sqrt(SOFT / Math.max(cc, 1e-4)))
        if (e && r) {
          const [s] = project(e.line, l.x[k], l.y[k])
          this.PC[o + k] = this.pieceOn(r, (e.s0 + s) % (r.line.len + 1e-6))
        } else this.PC[o + k] = this.field.pieceAt(l.x[k], l.y[k])
      }
      for (let k = l.n - 2; k >= 0; k--) {
        this.V[o + k] = Math.min(this.V[o + k], Math.sqrt(this.V[o + k + 1] ** 2 + 2 * BRAKE * l.step))
        this.C[o + k] = Math.min(this.C[o + k], Math.sqrt(this.C[o + k + 1] ** 2 + 2 * 2.1 * l.step))
      }
    }
    // stretches and gates
    const S: { lane: number; a: number; b: number; k: number; z: number }[] = []
    this.seg0 = new Int32Array(n).fill(-1)
    this.segN = new Int32Array(n)
    this.exitZebra = new Int32Array(n).fill(-1)
    this.zebrasOn = Array.from({ length: n }, () => [])
    this.laneGate = new Uint8Array(n)
    this.junctionOf = new Int32Array(n).fill(-1)
    this.connLocal = new Int32Array(n).fill(-1)
    this.junctions.forEach((j, ji) =>
      j.conns.forEach((c, k) => {
        this.junctionOf[c] = ji
        this.connLocal[c] = k
        this.junctionOf[this.fromLane[c]] = ji
      }),
    )
    this.edges.forEach((e, ei) => {
      for (const lane of [e.laneF, e.laneB])
        if (lane >= 0) {
          const fwd = lane === e.laneF,
            L = this.len[lane],
            jIn = fwd ? e.from : e.to,
            jOut = fwd ? e.to : e.from
          const zIn = jIn >= 0 ? (this.junctions[jIn].arms.find(a => a.edge === ei && a.a === fwd)?.zebra ?? -1) : -1,
            zOut = jOut >= 0 ? (this.junctions[jOut].arms.find(a => a.edge === ei && a.a === !fwd)?.zebra ?? -1) : -1
          const at = (z: number): number => {
            const q = lineAt(e.line, this.zebras[z].s)
            return project(this.lines[lane], q[0], q[1])[0]
          }
          this.zebras.forEach((q, z) => {
            if (q.edge === ei) this.zebrasOn[lane].push({ z, at: at(z) })
          })
          let a = 0
          this.seg0[lane] = S.length
          this.exitZebra[lane] = zIn
          if (zIn >= 0) a = at(zIn) + this.zebras[zIn].def.width / 2 + 0.2
          const mid = this.zebras
            .map((_, z) => z)
            .filter(z => this.zebras[z].edge === ei && z !== zIn && z !== zOut)
            .sort((p, q) => at(p) - at(q))
          for (const z of mid) {
            const h = this.zebras[z].def.width / 2
            S.push({ lane, a, b: at(z) - h - 0.9, k: 0, z })
            a = at(z) + h + 0.2
          }
          S.push({
            lane,
            a,
            b: zOut >= 0 ? at(zOut) - this.zebras[zOut].def.width / 2 - 0.9 : jOut >= 0 ? L - 0.4 : L,
            k: jOut >= 0 ? 1 : 2,
            z: zOut,
          })
          this.segN[lane] = S.length - this.seg0[lane]
          if (jIn < 0) this.laneGate[lane] |= 1
          if (jOut < 0) this.laneGate[lane] |= 2
        }
    })
    const c = S.length
    this.segLane = new Int32Array(c)
    this.segStart = new Float64Array(c)
    this.segStop = new Float64Array(c)
    this.gateKind = new Uint8Array(c)
    this.gateZebra = new Int32Array(c)
    S.forEach((s, i) => {
      this.segLane[i] = s.lane
      this.segStart[i] = s.a
      this.segStop[i] = s.b
      this.gateKind[i] = s.k
      this.gateZebra[i] = s.z
      if (s.b < s.a)
        this.fault(
          `no room between two crossings on road "${this.roads[this.edges[this.owner[s.lane]].road].def.id}"`,
          false,
        )
    })
  }

  /** Point and direction on a chain of lane, curve, lane. s counts from the start of the curve. */
  private chainAt(c: number, s: number): [number, number] {
    const a = this.fromLane[c],
      b = this.toLane[c],
      l = s < 0 ? this.lines[a] : s > this.len[c] ? this.lines[b] : this.lines[c],
      q = lineAt(l, s < 0 ? this.len[a] + s : s > this.len[c] ? s - this.len[c] : s)
    return [q[0], q[1]]
  }
  chainPose(c: number, s: number): [number, number, number] {
    const p = this.chainAt(c, s - AXLE),
      q = this.chainAt(c, s + AXLE)
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.atan2(q[1] - p[1], q[0] - p[0])]
  }
  private makeClashes(): void {
    for (const j of this.junctions) {
      const n = j.conns.length
      j.clash = new Uint8Array(n * n)
      const poses = j.conns.map(c => {
        const a = this.fromLane[c],
          b = this.toLane[c],
          s0 = this.segStop[this.seg0[a] + this.segN[a] - 1] - this.len[a] - MAXL,
          s1 = this.len[c] + this.segStart[this.seg0[b]] + MAXL,
          o: [number, number, number][] = []
        for (let s = s0; s < s1 + 0.5; s += 0.5) o.push(this.chainPose(c, Math.min(s, s1)))
        return o
      })
      for (let a = 0; a < n; a++)
        for (let b = 0; b < a; b++) {
          let hit =
            this.fromLane[j.conns[a]] === this.fromLane[j.conns[b]] ||
            this.toLane[j.conns[a]] === this.toLane[j.conns[b]]
          for (let p = 0; p < poses[a].length && !hit; p++)
            for (const q of poses[b]) {
              const w = poses[a][p]
              if (boxesTouch(w[0], w[1], w[2], MAXL + 0.3, MAXW + 0.2, q[0], q[1], q[2], MAXL + 0.3, MAXW + 0.2)) {
                hit = true
                break
              }
            }
          if (hit) j.clash[a * n + b] = j.clash[b * n + a] = 1
        }
      // somebody waiting at his line must not stand in anybody's way
      const said = new Set<string>()
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++)
          if (this.fromLane[j.conns[a]] !== this.fromLane[j.conns[b]]) {
            const w = poses[b][0]
            if (poses[a].some(q => boxesTouch(w[0], w[1], w[2], MAXL, MAXW, q[0], q[1], q[2], MAXL, MAXW))) {
              const t = `at junction "${j.id}" a turning lorry touches a car waiting on road "${this.roads[this.edges[this.owner[this.fromLane[j.conns[b]]]].road].def.id}"`
              if (!said.has(t)) {
                said.add(t)
                this.fault(t)
              }
            }
          }
    }
  }

  private node(x: number, y: number): number {
    this.nodes.push({ x, y, walks: [] })
    return this.nodes.length - 1
  }
  private addWalk(kind: number, line: Line, a: number, b: number, zebra: number, half: number): void {
    this.nodes[a].walks.push(this.walks.length)
    this.nodes[b].walks.push(this.walks.length)
    this.walks.push({ kind, line, a, b, zebra, half })
  }
  private gateTurn(e: Edge, end: 'start' | 'end'): NonNullable<GateDef['turn']> | null {
    const id = this.roads[e.road].def.id
    return this.map.gates.find(g => g.road === id && g.end === end)?.turn ?? null
  }
  /** where the pavement of a road reaches the one round the turning circle at its end */ private meets(
    e: Edge,
    t: NonNullable<GateDef['turn']>,
    o: number,
    start: boolean,
  ): number {
    let s = start ? 0 : e.line.len
    const want = Math.sqrt((t.outer + 1.5) ** 2 - o * o)
    for (let k = 0; k < 60; k++) {
      const q = lineAt(e.line, s)
      if (Math.hypot(q[0] - t.at[0], q[1] - t.at[1]) >= want) break
      s += start ? 0.25 : -0.25
    }
    return s
  }
  private makeWalks(): void {
    const D = this.map.defaults,
      ends: { a: [number, number]; b: [number, number]; lim: [number, number]; out: [number, number] }[] = []
    const width = (e: Edge, side: number): number => (this.roads[e.road].def.walk ?? [D.walk, D.walk])[side]
    const out = (e: Edge, side: number): number =>
      this.roads[e.road].def.width / 2 + Math.min(D.walkLine, width(e, side) / 2)
    this.edges.forEach((e, ei) => {
      const zs = this.zebras
        .map((_, z) => z)
        .filter(z => this.zebras[z].edge === ei)
        .sort((p, q) => this.zebras[p].s - this.zebras[q].s)
      const armZ = (j: number, start: boolean): number =>
        j < 0 ? -1 : (this.junctions[j].arms.find(a => a.edge === ei && a.a === start)?.zebra ?? -1)
      const za = armZ(e.from, true),
        zb = armZ(e.to, false),
        ta = e.from < 0 ? this.gateTurn(e, 'start') : null,
        tb = e.to < 0 ? this.gateTurn(e, 'end') : null,
        s0 = za >= 0 ? this.zebras[za].s : e.from >= 0 ? e.trimA + 1 : ta ? this.meets(e, ta, out(e, 0), true) : 0,
        s1 =
          zb >= 0
            ? this.zebras[zb].s
            : e.to >= 0
              ? e.line.len - e.trimB - 1
              : tb
                ? this.meets(e, tb, out(e, 0), false)
                : e.line.len
      const E = {
        a: [-1, -1] as [number, number],
        b: [-1, -1] as [number, number],
        lim: [s0, s1] as [number, number],
        out: [out(e, 0), out(e, 1)] as [number, number],
      }
      ends.push(E)
      for (const side of [0, 1])
        if (width(e, side) > 0.5) {
          const o = out(e, side) * (side ? -1 : 1),
            half = Math.min(0.42, width(e, side) / 2 - 0.3),
            at = (s: number): number => {
              const q = lineAt(e.line, s)
              return this.node(q[0] + Math.sin(q[3]) * o, q[1] - Math.cos(q[3]) * o)
            }
          let s = s0,
            n = at(s0)
          E.a[side] = n
          if (za >= 0) this.zebras[za].ends[side] = n
          for (const z of zs)
            if (z !== za && z !== zb && this.zebras[z].s > s0 && this.zebras[z].s < s1) {
              const m = at(this.zebras[z].s)
              this.zebras[z].ends[side] = m
              this.addWalk(0, this.round(offsetLine(e.line, s, this.zebras[z].s, o)), n, m, -1, half)
              s = this.zebras[z].s
              n = m
            }
          if (s1 > s + 0.5) {
            const m = at(s1)
            this.addWalk(0, this.round(offsetLine(e.line, s, s1, o)), n, m, -1, half)
            n = m
          }
          E.b[side] = n
          if (zb >= 0) this.zebras[zb].ends[side] = n
        }
      // the pavement leads round a turning circle to the other side of the road
      for (const [t, l] of [
        [ta, E.a],
        [tb, E.b],
      ] as const)
        if (t && l[0] >= 0 && l[1] >= 0) {
          const p = this.nodes[l[0]],
            q = this.nodes[l[1]],
            r = t.outer + 1.5,
            a = Math.atan2(p.y - t.at[1], p.x - t.at[0])
          let b = Math.atan2(q.y - t.at[1], q.x - t.at[0]) - a
          b -= Math.PI * 2 * Math.round(b / (Math.PI * 2))
          b -= Math.sign(b) * Math.PI * 2 /* the long way */
          const n = Math.ceil((r * Math.abs(b)) / 0.5)
          this.addWalk(
            0,
            resample(
              Array.from({ length: n + 1 }, (_, i): P3 =>
                i === 0
                  ? [p.x, p.y, 0]
                  : i === n
                    ? [q.x, q.y, 0]
                    : [t.at[0] + Math.cos(a + (b * i) / n) * r, t.at[1] + Math.sin(a + (b * i) / n) * r, 0],
              ),
              STEP,
            ),
            l[0],
            l[1],
            -1,
            0.42,
          )
        }
    })
    this.zebras.forEach((z, zi) => {
      const [a, b] = z.ends
      if (a < 0 || b < 0) {
        this.fault(`zebra "${z.def.id}" has no pavement on both sides`)
        return
      }
      const p = this.nodes[a],
        q = this.nodes[b],
        h = lineAt(this.edges[z.edge].line, z.s)[2]
      this.addWalk(
        2,
        resample(
          [
            [p.x, p.y, h],
            [q.x, q.y, h],
          ],
          STEP,
        ),
        a,
        b,
        zi,
        0.42,
      )
    })
    for (const j of this.junctions)
      j.arms.forEach((A, i) => {
        const B = j.arms[(i + 1) % j.arms.length]
        if (B === A) return
        // looking away from the junction: the left side of A meets the right side of B
        const sa = A.a ? 1 : 0,
          sb = B.a ? 0 : 1,
          ea = ends[A.edge],
          eb = ends[B.edge],
          a = A.a ? ea.a[sa] : ea.b[sa],
          b = B.a ? eb.a[sb] : eb.b[sb]
        if (a < 0 || b < 0) return
        const line = this.corner(
          this.nodes[a],
          this.armAt(A, A.trim)[3] + Math.PI,
          this.nodes[b],
          this.armAt(B, B.trim)[3],
          ea.out[sa] - this.roads[this.edges[A.edge].road].def.width / 2,
          eb.out[sb] - this.roads[this.edges[B.edge].road].def.width / 2,
        )
        this.addWalk(1, line, a, b, -1, 0.36)
      })
  }
  /** Leads a pavement round a bay beside the road. */
  private round(l: Line): Line {
    const B = this.map.bays
    if (!B?.length) return l
    const f = this.field,
      w = this.map.defaults.walkLine
    let o = linePoints(l),
      moved = false
    if (!o.some(p => B.some(b => polyDist(b, p[0], p[1]) < w + 1))) return l
    for (let r = 0; r < 14; r++) {
      o = o.map((p, i) => {
        const e = Math.min(i, o.length - 1 - i) * l.step,
          m = f.at(p[0], p[1]) + w
        if (e < 0.5 || m < 0.03) return p
        const gx = f.at(p[0] + 0.7, p[1]) - f.at(p[0] - 0.7, p[1]),
          gy = f.at(p[0], p[1] + 0.7) - f.at(p[0], p[1] - 0.7),
          g = Math.hypot(gx, gy)
        if (g < 0.1) return p
        moved = true
        const k = Math.min(m, 0.5)
        return [p[0] - (gx / g) * k, p[1] - (gy / g) * k, p[2]]
      })
      if (r % 3 === 2)
        o = o.map((v, i) =>
          i && i < o.length - 1
            ? [(o[i - 1][0] + 2 * v[0] + o[i + 1][0]) / 4, (o[i - 1][1] + 2 * v[1] + o[i + 1][1]) / 4, v[2]]
            : v,
        )
    }
    return moved ? resample(o, STEP) : l
  }
  /** Keeps a curve through a junction two metres away from the kerb. */
  private offKerb(l: Line): Line {
    const f = this.field
    let o = linePoints(l),
      moved = false
    for (let r = 0; r < 12; r++) {
      let hit = false
      o = o.map((p, i) => {
        const e = Math.min(i, o.length - 1 - i) * l.step
        if (e < 1 || f.at(p[0], p[1]) > 2) return p
        const gx = f.at(p[0] + 1, p[1]) - f.at(p[0] - 1, p[1]),
          gy = f.at(p[0], p[1] + 1) - f.at(p[0], p[1] - 1),
          g = Math.hypot(gx, gy)
        if (g < 0.1) return p
        hit = moved = true
        const m = Math.min(0.25, e * 0.1)
        return [p[0] + (gx / g) * m, p[1] + (gy / g) * m, p[2]]
      })
      if (!hit) break
      for (let k = 0; k < 2; k++)
        o = o.map((v, i) =>
          i && i < o.length - 1
            ? [(o[i - 1][0] + 2 * v[0] + o[i + 1][0]) / 4, (o[i - 1][1] + 2 * v[1] + o[i + 1][1]) / 4, v[2]]
            : v,
        )
    }
    return moved ? resample(o, STEP) : l
  }
  /** Path round a street corner: a curve, then pushed to an even distance from the kerb. */
  private corner(
    p: { x: number; y: number },
    hp: number,
    q: { x: number; y: number },
    hq: number,
    da: number,
    db: number,
  ): Line {
    const c = Math.hypot(q.x - p.x, q.y - p.y),
      k = c * 0.4,
      n = Math.max(3, Math.ceil(c / 0.7) + 1)
    let o: P3[] = []
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1),
        u = 1 - t,
        a = u * u * u,
        b = 3 * u * u * t,
        d = 3 * u * t * t,
        e = t * t * t
      let x = a * p.x + b * (p.x + Math.cos(hp) * k) + d * (q.x - Math.cos(hq) * k) + e * q.x,
        y = a * p.y + b * (p.y + Math.sin(hp) * k) + d * (q.y - Math.sin(hq) * k) + e * q.y
      if (i && i < n - 1)
        for (let r = 0; r < 24; r++) {
          const f = this.field,
            gx = f.at(x + 0.5, y) - f.at(x - 0.5, y),
            gy = f.at(x, y + 0.5) - f.at(x, y - 0.5),
            g = Math.hypot(gx, gy),
            m = clamp(-(da + (db - da) * t) - f.at(x, y), -0.6, 0.6)
          if (g < 0.05 || Math.abs(m) < 0.02) break
          x += (gx / g) * m
          y += (gy / g) * m
        }
      o.push([x, y, 0])
    }
    for (let r = 0; r < 3; r++)
      o = o.map((v, i) =>
        i && i < o.length - 1
          ? [(o[i - 1][0] + 2 * v[0] + o[i + 1][0]) / 4, (o[i - 1][1] + 2 * v[1] + o[i + 1][1]) / 4, 0]
          : v,
      )
    return resample(o, STEP)
  }
}
/** Half the distance between the axles: a car stands on two points of its path, so it cuts corners like a real one. */
export const AXLE = 1.35

/** Takes the kinks out of joined points without moving the line by more than a few centimetres. */
export function soften(p: P3[], closed: boolean): P3[] {
  const l = resample(p, 0.5),
    n = l.n
  let o = linePoints(l)
  for (let r = 0; r < 10; r++)
    o = o.map((v, i) => {
      if (!closed && (i === 0 || i === n - 1)) return v
      const a = o[i === 0 ? n - 2 : i - 1],
        b = o[i === n - 1 ? 1 : i + 1]
      return [
        (a[0] + 2 * v[0] + b[0]) / 4,
        (a[1] + 2 * v[1] + b[1]) / 4,
        ((a[2] ?? 0) + 2 * (v[2] ?? 0) + (b[2] ?? 0)) / 4,
      ]
    })
  return o
}
/** Way through a junction from the end of one lane to the start of another. */
function curve(a: Line, b: Line): Line {
  const n = a.n - 1,
    ha = nodeHeading(a, n),
    hb = nodeHeading(b, 0),
    px = a.x[n],
    py = a.y[n],
    qx = b.x[0],
    qy = b.y[0],
    c = Math.hypot(qx - px, qy - py),
    t = Math.abs(wrap(hb - ha)),
    det = Math.sin(hb - ha)
  let da = c / 2,
    db = c / 2
  if (Math.abs(det) > 0.25) {
    const u = ((qx - px) * Math.sin(hb) - (qy - py) * Math.cos(hb)) / det,
      v = ((qx - px) * Math.sin(ha) - (qy - py) * Math.cos(ha)) / det
    if (u > 0 && v > 0 && u < c * 2 && v < c * 2) {
      da = u
      db = v
    }
  }
  const k = t < 0.05 ? 2 / 3 : ((4 / 3) * Math.tan(t / 4)) / Math.tan(Math.min(t, 2.8) / 2),
    ka = da * k,
    kb = db * k,
    o: P3[] = [],
    m = Math.max(4, Math.ceil(c * 3))
  for (let i = 0; i <= m; i++) {
    const s = i / m,
      u = 1 - s,
      A = u * u * u,
      B = 3 * u * u * s,
      C = 3 * u * s * s,
      D = s * s * s
    o.push([
      A * px + B * (px + Math.cos(ha) * ka) + C * (qx - Math.cos(hb) * kb) + D * qx,
      A * py + B * (py + Math.sin(ha) * ka) + C * (qy - Math.sin(hb) * kb) + D * qy,
      a.z[n] + (b.z[0] - a.z[n]) * s,
    ])
  }
  return resample(o, 0.5)
}
function tightest(l: Line): number {
  let k = 0
  for (let s = 1; s < l.len - 1; s += 0.5)
    k = Math.max(k, Math.abs(wrap(headingAt(l, s + 1) - headingAt(l, s - 1))) / 2)
  return 1 / Math.max(k, 1e-4)
}
