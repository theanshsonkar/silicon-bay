import type { World } from '../sim/world.ts'
import type { Rig } from './rig.ts'
/** What can be seen from each piece of road, worked out beforehand, when the city is built: { parts: [ids], pieces: { "<piece id>": [part, metres, part, metres, ...] } }. Without the file everything counts as visible. */
export interface SightFile {
  parts: string[]
  pieces: Record<string, number[]>
}
export class SeenList {
  /** 1 = can be seen from here in some direction */ readonly on: Uint8Array
  private ofPiece: (Int16Array | null)[]
  private version = -1
  private open = true
  private w: World
  /** buildings on the present list, and pieces without a list */ count = 0
  missing = 0
  constructor(w: World, f: SightFile | null) {
    this.w = w
    const B = w.net.map.buildings,
      at = new Map(B.map((b, i) => [b.id, i]))
    this.on = new Uint8Array(B.length).fill(1)
    const title = B.flatMap((b, i) => (b.kind === 'title' ? [i] : [])),
      known = new Set(f?.parts ?? [])
    // whatever the file does not know (a new building) is always drawn
    const fresh = B.flatMap((b, i) => (known.has(b.id) || (b.kind === 'title' && known.has('title')) ? [] : [i]))
    this.ofPiece = w.net.pieces.map(p => {
      const q = f?.pieces[p.id]
      if (!q) {
        this.missing++
        return null
      }
      const o = [...fresh]
      for (let k = 0; k < q.length; k += 2) {
        const id = f!.parts[q[k]],
          i = at.get(id)
        if (i !== undefined) o.push(i)
        else if (id === 'title') o.push(...title)
      }
      return Int16Array.from(o)
    })
  }
  /** The present piece, the one behind and the next two: so nothing comes up late at a border. */
  update(r: Rig): void {
    const W = this.w.watch,
      near =
        r.play === 'tour' &&
        !r.flying &&
        !r.film &&
        (r.showing === 'seat' || r.showing === 'behind' || r.showing === 'wheel') &&
        r.ez < 9
    if (!near || W.now < 0) {
      if (!this.open) {
        this.on.fill(1)
        this.open = true
        this.count = this.on.length
      }
      this.version = -1
      return
    }
    if (W.version === this.version) return
    this.version = W.version
    this.open = false
    this.on.fill(0)
    this.put(this.last)
    if (W.now !== this.now) {
      this.last = this.now
      this.now = W.now
    }
    this.put(W.now)
    this.put(this.last)
    for (let k = 0; k < Math.min(3, W.count); k++) this.put(W.next[k])
    this.count = 0
    for (let i = 0; i < this.on.length; i++) this.count += this.on[i]
  }
  private now = -1
  private last = -1
  private put(p: number): void {
    if (p < 0) return
    const l = this.ofPiece[p]
    if (!l) {
      this.on.fill(1)
      return
    }
    for (let k = 0; k < l.length; k++) this.on[l[k]] = 1
  }
}
