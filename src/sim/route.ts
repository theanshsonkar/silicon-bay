import { LOOP, type Net } from './net.ts'

/** Shortest ways over lanes. Used at the start and when the cab gets a new goal; arrays are reused. */
export class Router {
  private d: Float64Array
  private from: Int32Array
  private done: Uint8Array
  readonly net: Net
  readonly out: Int32Array
  count = 0
  constructor(net: Net) {
    this.net = net
    this.d = new Float64Array(net.links)
    this.from = new Int32Array(net.links)
    this.done = new Uint8Array(net.links)
    this.out = new Int32Array(net.links + 2)
  }
  /** Fills `out` with the links after `a` up to and including `b`; returns the metres from place sa on a to sb on b, or -1. */
  find(a: number, sa: number, b: number, sb: number): number {
    const N = this.net
    this.count = 0
    if (a === b && sb >= sa) return sb - sa
    const { d, from, done } = this
    d.fill(1e9)
    from.fill(-1)
    done.fill(0)
    for (let k = 0; k < N.next[a].length; k++) {
      const q = N.next[a][k]
      d[q] = N.len[a] - sa
      from[q] = -1
    }
    for (;;) {
      let u = -1,
        m = 1e9
      for (let i = 0; i < N.links; i++)
        if (!done[i] && d[i] < m) {
          m = d[i]
          u = i
        }
      if (u < 0) return -1
      if (u === b) break
      done[u] = 1
      const w = m + N.len[u] + (N.kind[u] === LOOP ? 2000 : 0) // out of the city only if there is no other way
      for (let k = 0; k < N.next[u].length; k++) {
        const q = N.next[u][k]
        if (w < d[q]) {
          d[q] = w
          from[q] = u
        }
      }
    }
    let n = 0
    for (let u = b; u >= 0; u = from[u]) this.out[n++] = u
    for (let i = 0, j = n - 1; i < j; i++, j--) {
      const t = this.out[i]
      this.out[i] = this.out[j]
      this.out[j] = t
    }
    this.count = n
    return d[b] + sb
  }
}

/** Lanes from which one can drive everywhere and back without leaving the city through a gate. loops: these ways round the end of a road count as well (true: all of them) */
export function innerLanes(net: Net, loops: boolean | ReadonlySet<number> = false): Set<number> {
  const run = (start: number, back: boolean): Set<number> => {
    const seen = new Set([start]),
      q = [start]
    while (q.length) {
      const u = q.pop()!
      for (let v = 0; v < net.links; v++)
        if (
          (net.kind[v] !== LOOP || loops === true || (loops !== false && loops.has(v))) &&
          !seen.has(v) &&
          (back ? net.next[v].includes(u) : net.next[u].includes(v))
        ) {
          seen.add(v)
          q.push(v)
        }
    }
    return seen
  }
  let best = new Set<number>()
  for (let i = 0; i < net.links; i++)
    if (net.kind[i] === 0 && !best.has(i)) {
      const b = run(i, true),
        s = new Set([...run(i, false)].filter(v => b.has(v)))
      if (s.size > best.size) best = s
    }
  return best
}
