import { LANE, LOOP, type Net } from './net.ts'

/** Which road pieces matter now: the present one and those the cab can reach next. The picture side loads and shows what belongs to them.
 *  A piece id is "<road id>:<number along the road>", 10 to 15 m long, the same for both directions, and stays the same as long as that road keeps its line. */
export const AHEAD = 96
export class PieceWatch {
  readonly net: Net
  now = -1
  /** coming pieces, nearest first; dist in metres; sure: 1 = the cab will come here, 0 = it may */
  readonly next = new Int16Array(AHEAD)
  readonly dist = new Float32Array(AHEAD)
  readonly sure = new Uint8Array(AHEAD)
  count = 0
  /** grows whenever the list was made anew */
  version = 0
  private mark: Int32Array
  private stamp = 0
  private queue: Int32Array
  private far: Float64Array
  private linkMark: Int32Array
  /** pieces of other roads that lie side by side with this one: only reachable when steered by hand, over the corner of a junction */ private side: number[][]
  constructor(net: Net) {
    this.net = net
    const P = net.pieces,
      R = net.roads
    this.side = P.map(p => {
      const o: number[] = []
      for (let k = 0; k < P.length; k++)
        if (
          P[k].road !== p.road &&
          Math.hypot(P[k].at[0] - p.at[0], P[k].at[1] - p.at[1]) <
            (p.len + P[k].len + R[p.road].def.width + R[P[k].road].def.width) / 2 + 2
        )
          o.push(k)
      return o
    })
    this.mark = new Int32Array(net.pieces.length)
    this.linkMark = new Int32Array(net.links)
    this.queue = new Int32Array(net.links)
    this.far = new Float64Array(net.links)
  }
  private add(p: number, d: number, sure: number): void {
    if (p < 0 || this.mark[p] === this.stamp || this.count >= AHEAD) return
    this.mark[p] = this.stamp
    this.next[this.count] = p
    this.dist[this.count] = d
    this.sure[this.count++] = sure
  }
  private along(l: number, s: number, d: number, reach: number, sure: number): void {
    const N = this.net,
      o = N.off[l]
    for (let k = Math.max(0, Math.ceil(s / N.step[l])); k < N.cnt[l]; k += 2) {
      const q = d + k * N.step[l] - s
      if (q > reach) return
      this.add(N.PC[o + k], q, sure)
    }
    this.add(N.PC[o + N.cnt[l] - 1], d + N.len[l] - s, sure)
  }
  /** known: the planned way of the cab (links, first = present), or none while the visitor steers */
  update(piece: number, link: number, s: number, path: Int32Array | null, reach: number): void {
    const N = this.net
    this.now = piece
    this.version++
    this.stamp++
    this.count = 0
    if (piece >= 0) this.mark[piece] = this.stamp
    if (link < 0) return
    if (path) {
      let d = 0,
        from = s
      for (let q = 1; q < path.length && d < reach; q++) {
        const l = path[q]
        if (l < 0) break
        this.along(l, from, d, reach, 1)
        d += N.len[l] - from
        from = 0
      }
    }
    // every way that is possible from here, nearest first
    let head = 0,
      end = 0
    const Q = this.queue,
      D = this.far
    this.linkMark[link] = this.stamp
    Q[end] = link
    D[end++] = -s
    while (head < end) {
      const l = Q[head],
        d = D[head++]
      if (!path || head > 1) this.along(l, Math.max(0, -d), Math.max(0, d), path ? reach * 0.5 : reach, 0)
      const e = d + N.len[l]
      if (e > (path ? reach * 0.5 : reach)) continue
      for (let k = 0; k < N.next[l].length; k++) {
        const m = N.next[l][k]
        if (this.linkMark[m] === this.stamp || N.kind[m] === LOOP) continue
        this.linkMark[m] = this.stamp
        let i = end++
        while (i > head && D[i - 1] > e) {
          Q[i] = Q[i - 1]
          D[i] = D[i - 1]
          i--
        }
        Q[i] = m
        D[i] = e
      }
    }
    // steering by hand one can turn round: the pieces behind, too
    if (!path && piece >= 0) {
      for (const k of this.side[piece]) this.add(k, N.pieces[k].len, 0)
      const r = N.roads[N.pieces[piece].road],
        i = piece - r.piece0
      for (let k = 1; k <= 3; k++)
        for (let g = -1; g <= 1; g += 2) {
          let j = i + k * g
          if (r.def.closed) j = (j + r.pieces) % r.pieces
          if (j >= 0 && j < r.pieces) this.add(r.piece0 + j, k * N.pieces[piece].len, 0)
        }
      if (N.kind[link] === LANE) {
        const e = N.edges[N.owner[link]],
          o = e.laneF === link ? e.laneB : e.laneF
        if (o >= 0) this.along(o, N.len[o] * (1 - s / N.len[link]), 0, reach * 0.4, 0)
      }
    }
  }
}
