/** Even picture times. The browser's time stamps tremble (Safari rounds them to whole milliseconds), but a screen shows its pictures in a steady beat: so time goes on by whole beats, and what is left over is given back so slowly that nobody sees it. A picture that was missed counts as two beats, for that is how long the old one stood; after a longer break the city simply goes on, without a jump. */
const RATES = [30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240],
  KEEP = 64,
  FEW = 8
export class Pace {
  /** seconds between two pictures of this screen */ beat = 1 / 60
  /** a new picture only at every n-th beat: an even 30 is calmer than a swinging 45, an even 60 than a swinging 90 */ every = 1
  /** beats the last picture came too late */ late = 0
  private gaps = new Float64Array(KEEP)
  private sorted = new Float64Array(KEEP)
  private n = 0
  private last = 0
  private drawn = 0
  private owed = 0
  /** time stamp of a turn of the screen in milliseconds -> seconds by which the city goes on; 0: no picture this time */
  step(now: number): number {
    const gap = (now - this.last) / 1000,
      first = !this.last
    this.last = now
    this.late = 0
    if (first) {
      this.drawn = now
      return 0
    }
    if (gap > 0.003 && gap < 0.06) {
      this.gaps[this.n++ % KEEP] = gap
      if (this.n >= FEW && this.n % 4 === 0) this.measure()
    }
    const b = this.beat,
      since = (now - this.drawn) / 1000
    if (this.every > 1 && since < (this.every - 0.5) * b) return 0
    this.drawn = now
    if (since > 0.25) {
      this.owed = 0
      this.late = 9
      return b * this.every
    }
    this.owed += since
    const beats = Math.min(this.every + 2, Math.max(1, Math.round(this.owed / b)))
    this.late = Math.max(0, Math.round(since / b) - this.every)
    let dt = beats * b
    this.owed -= dt
    if (Math.abs(this.owed) > b * 1.5) this.owed = 0
    const back = Math.max(-0.02 * b, Math.min(0.02 * b, this.owed * 0.05))
    this.owed -= back
    return (dt += back)
  }
  /** the page was away: what passed meanwhile does not count */ rest(): void {
    this.last = 0
    this.owed = 0
  }
  /** The beat: all the time that passed, over all the beats in it, so that the trembling cancels out. A known rate that lies close by is taken instead. */
  private measure(): void {
    const m = Math.min(this.n, KEEP),
      S = this.sorted
    S.fill(9)
    for (let i = 0; i < m; i++) {
      const v = this.gaps[i]
      let j = i
      while (j > 0 && S[j - 1] > v) {
        S[j] = S[j - 1]
        j--
      }
      S[j] = v
    } // sorted without making anything new
    let sum = 0,
      k = 0
    const mid = S[Math.floor(m * 0.4)]
    for (let i = 0; i < m; i++) {
      sum += S[i]
      k += Math.max(1, Math.round(S[i] / mid - 0.2))
    }
    const raw = sum / k
    let best = raw,
      off = 0.025
    for (const r of RATES) {
      const d = Math.abs(raw * r - 1)
      if (d < off) {
        off = d
        best = 1 / r
      }
    }
    this.beat = best
  }
}
