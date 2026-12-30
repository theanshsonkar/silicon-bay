/** GitHub's front: a commit grid. Squares light up one after another in waves; a click adds a commit. One byte per square, meant for one tiny texture. */
export const WAVE = 16
export class Commits {
  readonly cols: number
  readonly rows: number
  /** 0 dark to 4 bright green, 5 = just added */ readonly level: Uint8Array
  private extraAt: Float64Array
  private extraCell: Int32Array
  private n = 0
  constructor(cols: number, rows: number) {
    this.cols = cols
    this.rows = rows
    this.level = new Uint8Array(cols * rows)
    this.extraAt = new Float64Array(24).fill(-1e9)
    this.extraCell = new Int32Array(24)
  }
  get added(): number {
    return this.n
  }
  private noise(i: number, w: number): number {
    let h = Math.imul(i + 1, 374761393) ^ Math.imul(w + 1, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  /** A visitor's commit: the square nearest to where he clicked (0 to 1 across, 0 to 1 up), or any. */
  add(t: number, u = this.noise(this.n, 77), v = this.noise(this.n, 78)): number {
    const c = Math.min(this.cols - 1, Math.max(0, Math.floor(u * this.cols))),
      r = Math.min(this.rows - 1, Math.max(0, Math.floor(v * this.rows))),
      k = this.n++ % this.extraAt.length
    this.extraAt[k] = t
    return (this.extraCell[k] = r * this.cols + c)
  }
  /** Works out all squares for this moment. true = something changed, the texture has to be sent again. */
  at(t: number): boolean {
    let changed = false
    const w = Math.floor(t / WAVE),
      p = (t / WAVE - w) * 1.7
    for (let r = 0; r < this.rows; r++)
      for (let c = 0; c < this.cols; c++) {
        const i = r * this.cols + c,
          start = (c / this.cols) * 0.8 + this.noise(i, 5) * 0.28,
          old = this.noise(i, w),
          now = this.noise(i, w + 1)
        const of = (x: number): number => (x < 0.3 ? 0 : x < 0.52 ? 1 : x < 0.72 ? 2 : x < 0.88 ? 3 : 4)
        let v = p > start ? of(now) : of(old)
        if (p > start && p < start + 0.03 && v > 0) v = 5
        if (this.level[i] !== v) {
          this.level[i] = v
          changed = true
        }
      }
    for (let k = 0; k < this.extraAt.length; k++) {
      const a = t - this.extraAt[k]
      if (a >= 0 && a < 60) {
        const v = a < 0.5 ? 5 : 4,
          i = this.extraCell[k]
        if (this.level[i] !== v) {
          this.level[i] = v
          changed = true
        }
      }
    }
    return changed
  }
}
