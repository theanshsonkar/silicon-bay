import * as T from 'three'
/** Hands numbers over to the graphics card in small portions, one thing after another, so that no picture has to wait. */
interface Job {
  target: number
  buffer: WebGLBuffer
  data: ArrayBufferView
  at: number
  done?: () => void
}
export class Feed {
  private jobs: Job[] = []
  private gl: WebGL2RenderingContext
  /** bytes on the graphics card that came through here */ bytes = 0
  /** bytes per picture */ readonly portion: number
  /** longest time in one picture, ms */ longest = 0
  constructor(r: T.WebGLRenderer, portion = 500_000) {
    this.gl = r.getContext() as WebGL2RenderingContext
    this.portion = portion
  }
  get waiting(): number {
    return this.jobs.length
  }
  private buffer(target: number, data: ArrayBufferView, done?: () => void): WebGLBuffer {
    const g = this.gl,
      b = g.createBuffer()!
    this.jobs.push({ target, buffer: b, data, at: -1, done })
    this.bytes += data.byteLength
    return b
  }
  /** done: called when the last of the three is on the card */
  geometry(place: Uint16Array, turn: Int8Array, list: Uint16Array | Uint32Array, done: () => void): T.BufferGeometry {
    const g = this.gl,
      n = place.length / 4,
      q = new T.BufferGeometry(),
      A = this.buffer(g.ARRAY_BUFFER, place),
      B = this.buffer(g.ARRAY_BUFFER, turn),
      I = this.buffer(g.ELEMENT_ARRAY_BUFFER, list, done),
      at = (b: WebGLBuffer, type: number, size: number, normal = false): T.BufferAttribute =>
        new T.GLBufferAttribute(b, type as 5126, 4, size as 2, n, normal) as unknown as T.BufferAttribute
    q.setAttribute('position', at(A, g.UNSIGNED_SHORT, 2))
    q.setAttribute('tag', at(A, g.UNSIGNED_SHORT, 2))
    q.setAttribute('normal', at(B, g.BYTE, 1, true))
    q.setAttribute('light', at(B, g.BYTE, 1, true))
    const wide = list instanceof Uint32Array
    q.setIndex(
      new T.GLBufferAttribute(
        I,
        (wide ? g.UNSIGNED_INT : g.UNSIGNED_SHORT) as 5126,
        1,
        wide ? 4 : 2,
        list.length,
      ) as unknown as T.BufferAttribute,
    )
    q.userData.bytes = place.byteLength + turn.byteLength + list.byteLength
    return q
  }
  dispose(q: T.BufferGeometry): void {
    this.bytes -= q.userData.bytes ?? 0
    q.dispose()
  }
  /** all: until nothing waits any more */
  step(all = false): void {
    if (!this.jobs.length) return
    const g = this.gl,
      t = performance.now()
    let left = all ? Infinity : this.portion
    const was = g.getParameter(g.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null
    g.bindVertexArray(null) // three.js remembers what it has bound and gets it back below
    while (left > 0 && this.jobs.length) {
      const j = this.jobs[0],
        d = j.data
      g.bindBuffer(j.target, j.buffer)
      if (j.at < 0) {
        g.bufferData(j.target, d.byteLength, g.STATIC_DRAW)
        j.at = 0
      }
      const n = Math.min(d.byteLength - j.at, Math.max(65536, left))
      g.bufferSubData(j.target, j.at, new Uint8Array(d.buffer, d.byteOffset + j.at, n))
      j.at += n
      left -= n
      if (j.at >= d.byteLength) {
        this.jobs.shift()
        j.done?.()
      }
      if (!all && performance.now() - t > 1.6) break
    }
    g.bindVertexArray(was)
    if (!all) this.longest = Math.max(this.longest, performance.now() - t)
  }
}
