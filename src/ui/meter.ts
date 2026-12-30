/** Small hidden display (key P): what a picture costs on this computer. Counts only while it is open. */
export interface Readings {
  calls: number
  triangles: number
  script: number
  bytes: number
  loaded: string
  dots: string
  way: string
}
export class Meter {
  private box: HTMLElement
  private times = new Float32Array(600)
  private at = new Float64Array(600)
  private n = 0
  private shown = 0
  on = false
  constructor(root: HTMLElement) {
    this.box = Object.assign(document.createElement('pre'), { id: 'meter', hidden: true })
    root.append(this.box)
  }
  toggle(): void {
    this.on = !this.on
    this.box.hidden = !this.on
    this.n = 0
  }
  /** now: ms, gap: ms since the last picture */
  step(now: number, gap: number, r: () => Readings): void {
    if (!this.on) return
    if (gap > 0) {
      this.times[this.n % 600] = gap
      this.at[this.n++ % 600] = now
    }
    if (now - this.shown < 500 || !this.n) return
    this.shown = now
    let sum = 0,
      k = 0,
      worst = 0,
      late = 0
    for (let i = 0; i < Math.min(600, this.n); i++)
      if (now - this.at[i] < 5000) {
        sum += this.times[i]
        k++
        worst = Math.max(worst, this.times[i])
        if (this.times[i] > 25) late++
      }
    const q = r(),
      f = (v: number): string => v.toLocaleString('en-US').replace(/,/g, ' ')
    this.box.textContent = `picture      ${(sum / Math.max(1, k)).toFixed(1)} ms   (${((1000 * k) / Math.max(1, sum)).toFixed(0)} a second)\nlongest, 5 s ${worst.toFixed(1)} ms   (${late} of ${k} over 25 ms)\nscript       ${q.script.toFixed(1)} ms\ndraw calls   ${q.calls}\ntriangles    ${f(q.triangles)}\nmemory       ${(q.bytes / 1048576).toFixed(0)} MB (own count)\nloaded       ${q.loaded}\nunpacked     ${q.way}\ndots         ${q.dots}`
  }
}
