/** Keeps the pictures even on any computer or phone: it lowers the fineness of the picture when the time does not suffice, and raises it again when there is plenty, never the contents. Knows nothing of three.js.
 *  The view from above and the road have a step of their own each, for they cost differently; flights have none: they are never counted, nor are the first moments after a change, a new size of the window or files that still come in. Down after two seconds of steady lack, up only after half a minute with much to spare, at most two changes a minute, and only in a moment in which nobody sees it. */
export interface Look {
  /** share of the dots of the canvas, each way, at most */ share: number
  /** millions of dots at most */ dots: number
  /** four values a point instead of two */ fine: boolean
  /** soft upper and lower edge */ soft: boolean
}
const look = (share: number, dots: number, fine: boolean, soft: boolean): Look => ({ share, dots, fine, soft })
export const ABOVE: readonly Look[] = [
  look(1, 99, true, true),
  look(0.85, 99, true, true),
  look(0.85, 99, false, true),
  look(0.72, 99, false, true),
  look(0.6, 99, false, false),
  look(0.5, 99, false, false),
]
/** on the road there is a budget of dots: a big window does not get more of them than a laptop can carry (M1, Safari: 4.0 million with four values take 14.3 ms, 5.6 million 17.3) */
export const ROAD: readonly Look[] = [
  look(1, 99, true, true),
  look(1, 4.1, true, true),
  look(1, 3.1, true, true),
  look(0.92, 2.3, true, true),
  look(0.85, 2.1, false, true),
  look(0.72, 1.6, false, true),
  look(0.6, 1.1, false, false),
  look(0.5, 0.8, false, false),
]
/** the lowest step on the road for a strong computer */ const HELD = 3
export type Scene = 0 | 1 | 2 /* from above, on the road, in flight */
export const STEPS_OF = [ABOVE, ROAD] as const
const GOAL = 1 / 60,
  /** seconds */ LACK = 2,
  RESERVE = 30,
  /** on the road, back to what it was */ SOON = 6,
  AGAIN = 300,
  MINUTE = 60,
  HURRY = 8
export class Quality {
  /** step of each scene: from above, on the road */ readonly level: [number, number]
  /** no better than this (after a loss of memory) */ readonly best: [number, number]
  /** a picture at every n-th beat */ every = 1
  /** on the road, before any dots go: how far distant things may become simpler, 0 to 2 (blocks.ts) */ detail = 0
  /** a computer whose card can do it: on the road it keeps about two thirds of the dots each way, for fewer hardly help it (M1: 15 ms with all dots and 351 000 triangles, 16 ms with 72 % and 422 000). Only one that is far behind goes lower. */ readonly firm: boolean
  /** a phone: its card lowers its own clock as soon as it has time to spare, so that a picture always seems to take nearly the whole beat. There only what counts is whether the pictures come in time: down when they do not, and up for a try after half a minute in which they all did (iPhone: from 99 to 58 % of the dots each way at 58 pictures a second, and never back). */ readonly saves: boolean
  /** how often it has changed something */ changes = 0
  private lack = [0, 0]
  private good = [0, 0]
  private wish = [0, 0]
  private waits = [0, 0]
  private tried = [-1, -1]
  private triedAt = [-1e9, -1e9]
  private rose = [-1e9, -1e9]
  private miss = [0, 0]
  private at = [-1e9, -1e9]
  private scene: Scene = 1
  private t = 0
  private base = 1
  private calm = 0
  /** road, above: first steps; best: the finest step allowed, for each */
  constructor(road = 1, above = 0, best: readonly [number, number] = [0, 0], firm = false, saves = false) {
    this.firm = firm
    this.saves = saves
    this.best = [best[0], best[1]]
    this.level = [Math.max(above, best[0]), Math.max(firm ? Math.min(road, HELD) : road, best[1])]
  }
  /** The ride begins: what the opening was like says nothing about it. */
  afresh(): void {
    this.lack.fill(0)
    this.good.fill(0)
    this.miss.fill(0)
    this.wish.fill(0)
    this.detail = 0
    this.rest(2)
  }
  /** For so many seconds nothing counts: the page has just begun, the window has a new size, files come in. */
  rest(seconds: number): void {
    this.calm = Math.max(this.calm, seconds)
  }
  /** changes within the last minute */ get late(): number {
    return this.at.filter(a => this.t - a < MINUTE).length
  }
  /** dt: seconds of this picture. beat: seconds between two turns of the screen. late: beats it came too late. price: seconds from its beginning until the card had finished, 0 = not known. free: a moment in which a change is not seen. */
  step(dt: number, beat: number, late: number, price: number, scene: Scene, free: boolean): void {
    this.t += dt
    const S = STEPS_OF
    if (scene !== this.scene) {
      this.scene = scene
      this.calm = Math.max(this.calm, 1.2)
    } // the first moments after a change of scene say nothing yet
    const base = beat < 1 / 100 ? Math.max(1, Math.round(GOAL / beat)) : 1
    if (base !== this.base) {
      this.base = base
      this.every = base
    }
    for (const k of [0, 1])
      if (this.wish[k]) {
        this.waits[k] += dt
        if (free || (k === scene && this.wish[k] > 0 && this.waits[k] > HURRY)) this.change(k, this.wish[k])
      }
    if (scene === 2) return
    if (this.calm > 0) {
      this.calm -= dt
      return
    }
    const k = scene,
      L = this.level,
      goal =
        this.every > this.base || beat <= 1 / 45 || price < 0.75 * GOAL
          ? this.every * beat
          : GOAL /* only every second turn is met, though the screen could do more */
    this.miss[k] += ((late > 0 ? 1 : 0) - this.miss[k]) * Math.min(1, dt / 0.5) /* one slow second alone is no lack */
    const much = this.saves ? this.miss[k] > 0.1 || price > goal * 1.6 : this.miss[k] > 0.15 || price > goal * 0.97,
      light = this.saves
        ? this.miss[k] < 0.02
        : price > 0 &&
          this.miss[k] < 0.02 &&
          (this.all && L[k]
            ? price * (0.5 + (0.5 * this.area(k, L[k] - 1)) / this.area(k, L[k])) <
              goal * 0.9 /* half of the time goes with the dots, half does not: what would the better step take? */
            : price < goal * 0.58)
    this.lack[k] = much ? this.lack[k] + dt : Math.max(0, this.lack[k] - dt * 1.5)
    this.good[k] = light ? this.good[k] + dt : Math.max(0, this.good[k] - dt * 2)
    if (this.wish[k] > 0 && this.lack[k] === 0) this.wish[k] = 0
    if (this.wish[k] < 0 && this.good[k] === 0) this.wish[k] = 0
    if (this.lack[k] > LACK && k === 1 && this.detail < 2) {
      this.detail++
      this.lack[k] = 0
      this.easy = 0
    } else if (
      this.lack[k] > LACK &&
      !this.wish[k] &&
      !(this.firm && k === 1 && L[k] >= HELD && (price ? price < goal * 1.5 : this.miss[k] < 0.8))
    ) {
      if (L[k] < S[k].length - 1) this.ask(k, 1)
      else if (this.every === this.base && this.lack[k] > LACK * 2 && this.late < 2) {
        this.every = this.base * 2
        this.after(k)
      }
    } // the simplest picture is still too much: an even half
    else if (this.good[k] > (k && !this.saves ? SOON : RESERVE) && !this.wish[k]) {
      if (this.every > this.base) {
        if (price < beat * this.base * 0.7 && this.late < 2) {
          this.every = this.base
          this.after(k)
        }
      } else if (L[k] > this.best[k] && !(this.tried[k] === L[k] - 1 && this.t - this.triedAt[k] < AGAIN))
        this.ask(k, -1)
    }
    if (k === 1 && this.detail) {
      this.easy = this.miss[k] < 0.02 && (!price || price < goal * 0.85) ? this.easy + dt : 0
      if (this.easy > 20) {
        this.detail--
        this.easy = 0
      }
    }
  }
  private all = 0
  private easy = 0
  private area(k: number, l: number): number {
    const o = STEPS_OF[k][l]
    return Math.min(this.all * o.share * o.share, o.dots * 1e6) * (o.fine ? 1 : 0.8)
  }
  private ask(k: number, d: number): void {
    this.wish[k] = d
    this.waits[k] = 0
  }
  private change(k: number, d: number): void {
    if (this.late >= 2) return
    if (d > 0 && this.t - this.rose[k] < AGAIN / 5) {
      this.tried[k] = this.level[k]
      this.triedAt[k] = this.t
    }
    if (d < 0) this.rose[k] = this.t
    this.level[k] += d
    this.after(k)
  }
  private after(k: number): void {
    this.changes++
    this.at.shift()
    this.at.push(this.t)
    this.lack[k] = this.good[k] = this.miss[k] = this.wish[k] = 0
    this.calm = Math.max(this.calm, 1)
  }
  /** how the picture of a scene is drawn; in flight as on the road */ of(scene: Scene): Look {
    return scene ? ROAD[this.level[1]] : ABOVE[this.level[0]]
  }
  get look(): Look {
    return this.of(this.scene)
  }
  /** Both share one buffer, and it is dear to make a new one: it has four values as long as one of them is to have them; the other gets fewer dots instead. */ get fine(): boolean {
    return ABOVE[this.level[0]].fine || ROAD[this.level[1]].fine
  }
  /** share of the dots, each way, for a canvas of so many */
  share(scene: Scene, dots: number): number {
    this.all = dots
    const l = this.of(scene)
    return Math.min(l.share, Math.sqrt((l.dots * 1e6) / dots)) * (this.fine && !l.fine ? 0.88 : 1)
  }
}
/** What the last minute was like, for each scene: pictures, and how many of them took over 25 ms. */
export class Lately {
  private n = new Uint16Array(180)
  private over = new Uint16Array(180)
  private second = new Int32Array(60).fill(-1)
  add(scene: Scene, ms: number, now: number): void {
    const s = Math.floor(now / 1000),
      i = s % 60
    if (this.second[i] !== s) {
      this.second[i] = s
      for (let k = 0; k < 3; k++) this.n[i * 3 + k] = this.over[i * 3 + k] = 0
    }
    this.n[i * 3 + scene]++
    if (ms > 25) this.over[i * 3 + scene]++
  }
  of(scene: Scene, now: number): [number, number] {
    const s = Math.floor(now / 1000)
    let n = 0,
      o = 0
    for (let i = 0; i < 60; i++)
      if (this.second[i] > s - 60) {
        n += this.n[i * 3 + scene]
        o += this.over[i * 3 + scene]
      }
    return [n, o]
  }
}
/** What a picture really takes, from the first line of the page's code until the card is done. It asks now and then, and never waits. */
export class Price {
  /** seconds, softened; 0: not known yet */ value = 0
  private g: WebGL2RenderingContext
  private count = 0
  private begun = 0
  private sync: WebGLSync | null = null
  private asks = 0
  private pipe = new MessageChannel()
  constructor(g: WebGL2RenderingContext) {
    this.g = g
    this.pipe.port1.onmessage = () => this.ask()
  }
  /** another scene: what the last one took says nothing about it */ fresh(): void {
    this.value = 0
  }
  begin(): void {
    this.begun = performance.now()
  }
  end(): void {
    if (this.sync || ++this.count % 10) return
    const g = this.g
    this.sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0)
    g.flush()
    this.asks = 0
    if (this.sync) setTimeout(() => this.ask(), Math.max(0, this.value * 700 - (performance.now() - this.begun)))
  }
  private ask(): void {
    const g = this.g,
      s = this.sync
    if (!s) return
    const done = g.getSyncParameter(s, g.SYNC_STATUS) === g.SIGNALED,
      v = (performance.now() - this.begun) / 1000
    if (!done && v < 0.2 && ++this.asks < 400 && !g.isContextLost()) {
      this.pipe.port2.postMessage(0)
      return
    }
    g.deleteSync(s)
    this.sync = null
    if (done) this.value = this.value ? this.value + (v - this.value) * 0.25 : v
  }
}
