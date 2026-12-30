import type { BuildingDef } from '../sim/mapformat.ts'
import { centroid } from '../sim/geom.ts'
import type { Net } from '../sim/net.ts'
import type { PieceWatch } from '../sim/pieces.ts'

/** Which part of the city has to be loaded next. A district is a street with everything that stands on it, unless a building names its own. */
export interface District {
  id: string
  buildings: number[]
  pieces: number[]
  state: 0 | 1 | 2
}
/** so many houses are too few for a mesh of their own (companies have their own models) */ const FEW = 10
export class Districts {
  readonly list: District[] = []
  readonly ofBuilding: Int16Array
  private ofPiece: Int16Array
  readonly homePiece: Int16Array
  private net: Net
  constructor(net: Net, b: BuildingDef[] = net.map.buildings) {
    this.net = net
    this.ofBuilding = new Int16Array(b.length)
    this.homePiece = new Int16Array(b.length)
    this.ofPiece = new Int16Array(net.pieces.length).fill(-1)
    const at = new Map<string, number>()
    const get = (id: string): number => {
      let i = at.get(id)
      if (i === undefined) {
        i = this.list.length
        at.set(id, i)
        this.list.push({ id, buildings: [], pieces: [], state: 0 })
      }
      return i
    }
    net.pieces.forEach((p, i) => {
      const d = get(net.roads[p.road].def.id)
      this.ofPiece[i] = d
      this.list[d].pieces.push(i)
    })
    b.forEach((q, i) => {
      const c = centroid(q.outline),
        stop = net.stops.find(s => s.building === q.id)
      let best = -1,
        bd = 1e18
      if (stop)
        best = net.PC[net.off[stop.lane] + Math.min(net.cnt[stop.lane] - 1, Math.round(stop.s / net.step[stop.lane]))]
      else
        net.pieces.forEach((p, k) => {
          const d = (p.at[0] - c[0]) ** 2 + (p.at[1] - c[1]) ** 2
          if (d < bd) {
            bd = d
            best = k
          }
        })
      this.homePiece[i] = best
      const d = get(q.district ?? net.roads[net.pieces[best].road].def.id)
      this.ofBuilding[i] = d
      this.list[d].buildings.push(i)
    })
    // a street with hardly a house on it is no mesh of its own: its houses go to the nearest bigger one
    const big = this.list.map(D => D.buildings.filter(k => b[k].kind !== 'company').length > FEW),
      mid = b.map(q => centroid(q.outline))
    this.list.forEach((D, i) => {
      if (big[i] || !D.buildings.length) return
      const c = mid[D.buildings[0]]
      let to = -1,
        bd = 1e18
      b.forEach((_, k) => {
        const o = this.ofBuilding[k]
        if (!big[o]) return
        const d = (mid[k][0] - c[0]) ** 2 + (mid[k][1] - c[1]) ** 2
        if (d < bd) {
          bd = d
          to = o
        }
      })
      if (to < 0) return
      for (const k of D.buildings) {
        this.list[to].buildings.push(k)
        this.ofBuilding[k] = to
      }
      for (const p of D.pieces) {
        this.list[to].pieces.push(p)
        this.ofPiece[p] = to
      }
      D.buildings = []
      D.pieces = []
      D.state = 2
    })
  }
  /** The most urgent district that is not loaded: where the cab is, then where it will be, then whatever lies nearest. -1 = all there. */
  wanted(w: PieceWatch, x: number, y: number): number {
    if (w.now >= 0 && this.list[this.ofPiece[w.now]].state === 0) return this.ofPiece[w.now]
    for (let i = 0; i < w.count; i++) {
      const d = this.ofPiece[w.next[i]]
      if (this.list[d].state === 0) return d
    }
    let best = -1,
      bd = 1e18
    for (let i = 0; i < this.list.length; i++) {
      const D = this.list[i]
      if (D.state !== 0) continue
      let m = 1e17
      for (let k = 0; k < D.pieces.length; k += 2) {
        const p = this.net.pieces[D.pieces[k]].at,
          d = (p[0] - x) ** 2 + (p[1] - y) ** 2
        if (d < m) m = d
      }
      if (m < bd) {
        bd = m
        best = i
      }
    }
    return best
  }
}
