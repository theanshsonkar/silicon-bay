import { BEATS, BPM, rand } from './clock.ts'
import { cut, decode, Gate, type Clip, type Fetcher } from './files.ts'
import { EVENTS, FLIGHT, launch, PLACES, SWITCH, type Event, type Flight, type Place } from './places.ts'
import { CHORD, score, type Note, type Sink, type Site } from './score.ts'
import { CUTS, FILES } from './cuts.ts'
import { Hum, tones } from './tones.ts'
import type { Ground } from './ground.ts'

/** The sound of Silicon Bay: nature, the companies and the cab, mixed with Web Audio. Music only in the opening.
 *
 *  const sound = create(new AudioContext(), { files: web('sounds/'), sites, water })   // inside the click on the sound button
 *  sound.on()                                                                          // also inside a click; only now the files are fetched
 *  every picture: sound.opening(..); sound.setListener(x, y, z, heading, inside); sound.update(t, speed)
 *  when something happens: sound.play('birds', x, y)
 *
 *  How the page is joined to it: see ears.ts.
 *
 *  The mix: birds, wind and water by place, the street softly and only near one. In the cab its motor and tyres, nature behind the glass. A place gets its turn (places.ts), one at a time; from above the one in the middle of the picture, as long as it is large there. While the rocket flies nothing else speaks.
 *  24 voices are built once and used again and again. Listening places are worked out ten times a second, not in every picture. */
export { score, type Site } from './score.ts'
export { BURN, PLACES, EVENTS, launch, type Place } from './places.ts'
export { clock, pulse } from './clock.ts'
export { web, packed, type Fetcher } from './files.ts'

export const VOICES = 24
const BEDS = ['birds-park', 'leaves-wind', 'bay-water', 'crickets-soft', 'street', 'cab'] as const,
  LOOPS = 4,
  TICK = 0.1,
  AIR = 343,
  /** second of the opening from which its end counts as reached, not as skipped */ ENDS = 19
/** always, in this order: what is heard first comes first. The companies come when one is near */ const ORDER = [
    'birds-park',
    'leaves-wind',
    'small',
    'cab',
    'street',
    'bay-water',
    'bird-robin-a',
    'bird-blackbird-a',
    'bird-chaffinch',
    'bird-robin-b',
    'bird-blackbird-b',
    'gull-far',
    'crickets-soft',
    'countdown-tick',
    'countdown-zero',
    'steam',
    'liftoff',
    'burn',
    'cheer',
    'car-hoot',
  ],
  BIRDS = ['bird-robin-a', 'bird-blackbird-a', 'bird-chaffinch', 'bird-robin-b', 'bird-blackbird-b']
/** What the opening needs, in the order of need, and until which second of it: fetched before it begins, unpacked first when the sound is allowed */ export const /** a phone before its opening: only what the opening itself plays comes over the line; the rest with later() */ WAIT =
    { on: false },
  SOON: [string, number][] = [
    ['opening', 22],
    ['small', 99],
    ['countdown-tick', CHORD],
    ['countdown-zero', CHORD],
    ['liftoff', 14],
    ['burn', 15],
  ]
/** from here on the opening may wait for the houses (show/growth.ts: STAND) */ const STANDS = 10.3
/** a sound of the opening that would come later than this is left out: better none than one in the wrong place */ const LATE = 0.04
/** the short flight at the end of the opening */ export type Cue = 'tick' | 'zero' | 'liftoff' | 'burn'
/** loudness of the beds */
const LEVEL = {
  'birds-park': 0.68,
  'leaves-wind': 0.27,
  'bay-water': 0.68,
  'crickets-soft': 0.16,
  /** traffic and people: under nature, and only near a street */ street: 0.3,
  /** tyres and air at full speed */ cab: 0.36,
  /** electric motor */ hum: 0.04,
  /** nature while a company has its turn (times) */ aside: 0.42,
  /** and the cab */ duck: 0.6,
  /** a company in its turn; heard through the glass it needs more */ own: 1.35,
  through: 1.5,
  opening: 2.1,
  /** houses, letters and bridge of the opening: small, under its music */ note: 0.34,
  /** the short flight at its end */ under: 0.55,
  /** flights by the way: from the street, from above, close to the pad */ far: [0.22, 0.06, 0.62],
}
/** endless sounds that keep step with something one sees: seconds of one round */ const STEP: Record<string, number> =
  { beat: (BEATS * 60) / BPM, 'lovable-heartbeat': 4.8 }
export interface Options {
  /** where the files come from: web(folder) or packed(...) */ files: Fetcher
  /** the building sites of the picture (growth.sites): needed for the opening */ sites?: readonly Site[]
  /** when the big letters sink into the park */ sink?: Sink
  /** the short flight in the opening: second, sound */ cues?: readonly (readonly [number, Cue])[]
  /** moments of the launch */ flight?: Flight
  /** outline of the water */ water?: readonly (readonly number[])[]
  /** what grows and drives where */ ground?: Ground
  /** other places; the ones with the same id are replaced in part */ places?: (Partial<Place> & { id: string })[]
  /** places are the whole list, none of the built-in ones is added */ only?: boolean
  /** a place gets its turn: the page may let its thing happen (birds of xAI), which then comes back as play() */ begin?: (
    id: string,
  ) => void
  volume?: number
  seed?: number
}
type Bus = 'world' | 'front'

class Voice {
  gain: GainNode
  low: BiquadFilterNode
  pan: StereoPannerNode | null
  private out: AudioNode
  src: AudioBufferSourceNode | null = null
  bus: Bus | '' = ''
  x = 0
  y = 0
  r = 0
  reach = 0
  base = 0
  placed = false
  rank = 0
  name = ''
  start = 0
  until = 0
  last = -1
  tone = -1
  side = -9
  /** place it belongs to, -1 = none */ of = -1
  /** its place let it speak: distance counts less */ turn = false
  constructor(c: BaseAudioContext) {
    this.gain = c.createGain()
    this.gain.gain.value = 0
    this.low = c.createBiquadFilter()
    this.low.type = 'lowpass'
    this.low.Q.value = 0.3
    this.low.frequency.value = 9000
    this.low.connect(this.gain)
    this.pan = c.createStereoPanner ? c.createStereoPanner() : null
    if (this.pan) this.gain.connect(this.pan)
    this.out = this.pan ?? this.gain
  }
  to(name: Bus, node: AudioNode): void {
    if (this.bus === name) return
    if (this.bus) this.out.disconnect()
    this.out.connect(node)
    this.bus = name
  }
}
const FIRST = BEDS.length + LOOPS

export class Sound {
  readonly ctx: BaseAudioContext
  /** the visitor wants sound */ wanted = false
  private vol: number
  private master: GainNode
  private bus: Record<Bus, AudioNode>
  private wall: BiquadFilterNode
  private wallGain: GainNode
  readonly voices: Voice[] = []
  private clips = new Map<string, Clip>()
  private files: Fetcher
  private asked = new Set<string>()
  private failed = new Set<string>()
  private open = 0
  private bytes = new Map<string, Promise<ArrayBuffer>>()
  private jobs = new Map<string, Promise<void>>()
  private line = new Gate(3)
  private work = new Gate(2)
  readonly places: Place[]
  private at: Float64Array
  private holds: (Voice | null)[]
  private water: readonly (readonly number[])[]
  private ground: Ground | undefined
  private hum: Hum | null = null
  private rnd: () => number
  private begin?: (id: string) => void
  private lx = 0
  private ly = 0
  private lz = 0
  private lh = 0
  private inside = false
  private wasInside: boolean | null = null
  private t = -1
  private speed = 0
  private tickAt = -1
  private syncAt = -9
  private birdAt = 4
  private notes: Note[]
  private next = 0
  private opened = -1
  private hush = 1
  private off_ = 0
  private band: Voice | null = null
  private bandFrom = 0
  private cues: readonly (readonly [number, Cue])[]
  private cued: Uint8Array
  /** the clock of the sound really moves: a phone says 'running' a moment before that */ private goes = true
  private seen = 0
  /** the picture has stood still for its houses, the music has not */ private waited = false
  /** which place has its turn, since when, until when nobody gets one */ who = -1
  private since = -99
  private free = 0
  private done: Float64Array
  private times: Uint16Array
  private said = 0
  /** from above: the company in the middle, -1 = none, and how large it is there, 0 to 1 */ private over = -1
  private k = 0
  private aloft = false
  /** its turn goes by a movement one sees */ private timed = false
  private lasts = 0
  private got: Uint8Array
  /** what is still to come of the launch, in page time; -1 = done */ private flight: [number, string, number, number][]
  private show: Float64Array
  private sx = 0
  private sy = 0
  private flying = -1
  private onHide = (): void => this.hidden(document.hidden)

  constructor(ctx: BaseAudioContext, o: Options) {
    this.ctx = ctx
    this.files = o.files
    this.vol = o.volume ?? 0.8
    this.rnd = rand(o.seed ?? 7)
    this.water = o.water ?? []
    this.ground = o.ground
    tones(ctx, this.clips)
    this.notes = o.sites ? score(o.sites, o.sink) : []
    this.begin = o.begin
    this.cues = o.cues ?? []
    this.cued = new Uint8Array(this.cues.length)
    this.flight = launch(o.flight ?? FLIGHT)
    this.show = new Float64Array(this.flight.length).fill(-1)
    this.places = o.only
      ? ((o.places ?? []) as Place[])
      : PLACES.map(p => ({ ...p, ...o.places?.find(q => q.id === p.id) }))
    this.at = new Float64Array(this.places.length).fill(-1)
    this.done = new Float64Array(this.places.length).fill(-1)
    this.times = new Uint16Array(this.places.length)
    this.holds = this.places.map(() => null)
    this.got = new Uint8Array(this.places.length)
    // all -> volume -> a soft ceiling: nothing can get over .92, whatever happens at once
    const top = ctx.createWaveShaper(),
      n = 1025,
      k = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1,
        a = Math.abs(x),
        v = a < 0.55 ? a : 0.55 + 0.37 * Math.tanh((a - 0.55) / 0.37)
      k[i] = Math.sign(x) * v
    }
    top.curve = k
    top.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.connect(top)
    this.wallGain = ctx.createGain()
    this.wall = ctx.createBiquadFilter()
    this.wall.type = 'lowpass'
    this.wall.Q.value = 0.4
    this.wall.frequency.value = 9000
    this.wall.connect(this.wallGain)
    this.wallGain.connect(this.master)
    this.bus = { world: this.wall, front: this.master }
    for (let i = 0; i < VOICES; i++) this.voices.push(new Voice(ctx))
    if (typeof document !== 'undefined' && this.live) document.addEventListener('visibilitychange', this.onHide)
  }
  /** a real output, not one that writes into memory */ private get live(): AudioContext | null {
    return 'startRendering' in this.ctx ? null : (this.ctx as AudioContext)
  }

  // ------ switch, volume, hidden tab
  /** Call it inside a click or key press: browsers allow sound only there. */
  on(): void {
    this.wanted = true
    clearTimeout(this.off_)
    if (this.live && this.live.state !== 'running')
      this.live.resume().catch(() => {
        /* the next click tries again */
      })
    this.fade(this.vol, this.opened >= 0 ? 0.12 /* in the middle of the opening it is there at once */ : 0.5)
    this.load()
  }
  off(): void {
    this.wanted = false
    this.fade(0, 0.12)
    this.rest(700)
  }
  toggle(): boolean {
    if (this.wanted) this.off()
    else this.on()
    return this.wanted
  }
  get volume(): number {
    return this.vol
  }
  set volume(v: number) {
    this.vol = Math.min(1, Math.max(0, v))
    if (this.wanted) this.fade(this.vol, 0.06)
  }
  private fade(to: number, tau: number): void {
    const g = this.master.gain,
      n = this.ctx.currentTime
    g.cancelScheduledValues(n)
    g.setTargetAtTime(to, n, tau)
  }
  private rest(ms: number): void {
    clearTimeout(this.off_)
    if (this.live)
      this.off_ = setTimeout(() => {
        void this.live?.suspend().catch(() => {
          /* already closed */
        })
      }, ms) as unknown as number
  }
  /** The tab goes away or comes back. Called by itself; public for pages that stop for other reasons. */
  hidden(away: boolean): void {
    if (!this.wanted) return
    if (away) {
      this.fade(0, 0.04)
      this.rest(250)
    } else {
      clearTimeout(this.off_)
      void this.live?.resume().catch(() => {
        /* the next click tries again */
      })
      this.fade(this.vol, 0.3)
    }
  }
  close(): void {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onHide)
    clearTimeout(this.off_)
    void this.live?.close()
  }

  // ------ the files: a few at a time, in the order of need; a file that does not come is only missing, and is asked for again with the next on()
  private load(): void {
    for (const f of this.failed) this.asked.delete(f)
    this.failed.clear()
    this.got.fill(0)
    const O = this.opened,
      soon = O >= 0 ? SOON.filter(q => O < q[1]).map(q => q[0]) : []
    // while the browser waits for a touch the files only come and lie ready as they are; unpacked they would take many times the memory. Then nothing has to come over the line any more.
    for (const f of [...soon, ...ORDER.filter(f => !soon.includes(f))].filter(
      f => !WAIT.on || SOON.some(q => q[0] === f),
    ))
      if (this.runs || f === 'opening') this.want(f)
      else
        this.bring(f).catch(() => {
          /* asked for again when it is needed */
        })
  }
  /** what WAIT held back */ later(): void {
    if (this.wanted) this.load()
  }
  private get runs(): boolean {
    return !this.live || this.live.state === 'running'
  }
  /** the file as it is, once */
  private bring(file: string): Promise<ArrayBuffer> {
    let b = this.bytes.get(file)
    if (!b && SWITCH[file] !== false && !this.asked.has(file)) {
      b = this.line.pass(() => this.files(file))
      this.bytes.set(file, b)
      b.catch(() => this.bytes.delete(file))
    }
    return b ?? Promise.reject(new Error(file))
  }
  private want(file: string): void {
    if (this.asked.has(file)) return
    if (SWITCH[file] === false) {
      this.asked.add(file)
      return
    }
    const come = this.bring(file)
    this.asked.add(file)
    this.open++
    this.jobs.set(
      file,
      (async () => {
        try {
          const d = await come,
            b = await this.work.pass(() => decode(this.ctx, d))
          if (this.asked.has(file)) cut(file, b, this.clips)
        } catch {
          this.failed.add(file)
        }
        this.bytes.delete(file)
        this.open--
      })(),
    )
  }
  /** Before the opening begins: its sounds have come, and are unpacked where sound is already allowed. Waits so many milliseconds at most. */
  async prepared(most: number): Promise<void> {
    if (!this.wanted) return
    const all = SOON.map(
      ([f]) =>
        this.jobs.get(f) ??
        this.bytes.get(f)?.catch(() => {
          /* missing */
        }),
    )
    await Promise.race([Promise.all(all), new Promise(y => setTimeout(y, most))])
  }
  /** The files of one place, when it comes near. */
  private fetch(i: number): void {
    if (this.got[i]) return
    this.got[i] = 1
    const p = this.places[i]
    for (const n of [
      ...(p.loop ? [p.loop] : []),
      ...(p.says?.flat().map(q => q[1]) ?? []),
      ...(p.when?.map(q => q[0]) ?? []),
      ...(p.some ?? []),
      ...(p.tick ?? []),
      ...Object.values(EVENTS)
        .filter(
          e => e.of === p.id || (p.id === 'theranos' && ['wrecking-ball', 'rubble', 'drop-plop'].includes(e.sounds[0])),
        )
        .flatMap(e => e.sounds),
    ])
      if (CUTS[n]) this.want(CUTS[n].file)
  }
  /** The opening is long and heard once: its memory is given back. */
  private forget(file: string): void {
    this.asked.delete(file)
    this.bytes.delete(file)
    for (const [n, c] of Object.entries(CUTS)) if (c.file === file) this.clips.delete(n)
  }
  /** Everything there (film, tests). */ async ready(): Promise<this> {
    for (const f of Object.keys(FILES)) this.want(f)
    await Promise.all(this.jobs.values())
    return this
  }
  get loaded(): boolean {
    return !this.open && this.asked.size > 0
  }

  // ------ every picture
  /** Where the ears are. heading: direction one looks to, radians, 0 = +x, counted towards +y. inside: in the cab */
  setListener(x: number, y: number, z: number, heading: number, inside: boolean): void {
    this.lx = this.ear[0] = x
    this.ly = this.ear[1] = y
    this.lz = this.ear[2] = z
    this.lh = heading
    this.inside = inside
  }
  readonly ear = [0, 0, 0]
  private get still(): boolean {
    return !this.wanted || (!!this.live && (this.live.state !== 'running' || !this.goes))
  }
  /** t: time of the page in seconds, speed of the cab in m/s */
  /** A short friendly hoot of a car that is met on its own side of the road; two tones as long as the recording is not there. */
  hoot(near: number): void {
    if (this.still || near <= 0) return
    if (this.clips.has('car-hoot')) {
      this.start('car-hoot', 'world', 0.4 * near, 0, 0.96 + 0.1 * this.rnd(), 1)
      return
    }
    const x = this.ctx,
      n = x.currentTime + 0.02,
      g = x.createGain(),
      f = x.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 1500
    g.gain.value = 0
    for (const k of [0, 0.2]) {
      g.gain.setTargetAtTime(0.07 * near, n + k, 0.008)
      g.gain.setTargetAtTime(0, n + k + 0.12, 0.02)
    }
    f.connect(g)
    g.connect(this.bus.world)
    for (const h of [415, 523]) {
      const o = x.createOscillator()
      o.type = 'square'
      o.frequency.value = h
      o.connect(f)
      o.start(n)
      o.stop(n + 0.5)
      if (h === 523)
        o.onended = () => {
          f.disconnect()
          g.disconnect()
        }
    }
  }
  update(t: number, speed: number): void {
    const was = this.t
    this.t = t
    this.speed = speed
    if (this.still) return
    const now = this.ctx.currentTime,
      jump = t < was || t - was > 1
    if (this.flying >= 0) {
      let more = false
      for (let k = 0; k < this.flight.length; k++) {
        const a = this.show[k]
        if (a < 0) continue
        more = true
        if (t < a - 0.05) continue
        this.show[k] = -1
        const [, n, g, r] = this.flight[k]
        if (t - a < 0.3) this.fire(EVENTS[n], EVENTS[n].sounds[0], this.sx, this.sy, g, r, Math.max(0, a - t))
      }
      if (!more && t > this.flying) this.flying = -1
    }
    for (let i = 0; i < this.places.length; i++) {
      const p = this.places[i]
      if (p.some || p.every) this.now_and_then(i, p, t, was, jump, now)
    }
    if (this.who >= 0) {
      const p = this.places[this.who],
        L = this.timed ? undefined : p.says?.[(this.times[this.who] - 1) % p.says.length]
      if (this.timed && !jump)
        for (const [n, e, m, g] of p.when!)
          if (Math.floor((t - m) / e) !== Math.floor((was - m) / e))
            this.speak(this.who, n, this.gain(p) * g, 0.98 + 0.04 * this.rnd(), true)
      if (L)
        for (; this.said < L.length && now - this.since >= L[this.said][0] - (this.aloft ? 0.09 : 0); this.said++) {
          const [, n, g, r] = L[this.said]
          this.speak(this.who, n, this.gain(p) * g, r * (0.98 + 0.04 * this.rnd()), true)
        }
    }
    if (now - this.tickAt >= TICK || now < this.tickAt || this.wasInside !== this.inside) {
      this.tickAt = now
      this.turns(now)
      this.listen(now)
    }
  }
  private now_and_then(i: number, p: Place, t: number, was: number, jump: boolean, now: number): void {
    const mine = this.who === i
    if (p.every) {
      if (!mine) return
      const k = Math.floor(t / p.every - (p.phase ?? 0))
      if (jump || k === Math.floor(was / p.every - (p.phase ?? 0))) return
      this.speak(i, p.tick![k % p.tick!.length], this.gain(p), 0.94 + 0.12 * this.rnd(), true)
      return
    }
    if (this.at[i] < 0 || jump) this.at[i] = t + p.wait![0] * this.rnd()
    if (t < this.at[i]) return
    this.at[i] = t + p.wait![0] + (p.wait![1] - p.wait![0]) * this.rnd()
    if (
      mine ||
      this.flying >= 0 ||
      this.hush < 1 ||
      now < this.since + p.turn ||
      this.loud(p.x, p.y, p.r, p.reach) < 0.03
    )
      return
    this.speak(
      i,
      p.some![Math.floor(this.rnd() * p.some!.length)],
      p.soft * (0.7 + 0.6 * this.rnd()),
      0.92 + 0.16 * this.rnd(),
      false,
    )
  }
  private speak(i: number, name: string, gain: number, rate: number, turn: boolean): void {
    const p = this.places[i],
      v = this.start(name, 'world', gain, 0, rate, turn ? 2 : 0)
    if (v) {
      v.of = i
      v.turn = turn
      this.put(v, p.x, p.y, p.r, p.reach)
    }
  }

  // ------ whose turn it is
  private turns(now: number): void {
    const P = this.places,
      W = this.who,
      A = this.aloft,
      quiet = this.hush < 1 || (!A && (this.flying >= 0 || this.lz > 70))
    for (let i = 0; i < P.length; i++)
      if (
        this.done[i] >= 0 &&
        i !== W &&
        now - this.done[i] > 20 &&
        this.loud(P[i].x, P[i].y, P[i].r, P[i].reach) < 0.02
      )
        this.done[i] = -1 // left behind: the next visit may hear it again
    if (
      W >= 0 &&
      this.shown !== this.heard &&
      (this.shown ? P.some(p => p.id === this.shown && (p.turn > 0 || A)) : A)
    ) {
      if (!this.shown) this.heard = ''
      for (const v of this.voices)
        if (v.turn && v.of === W && v.until > now && !v.src!.loop) {
          v.placed = false
          v.gain.gain.setTargetAtTime(0, now, A ? 0.2 : 0.12)
          v.until = Math.min(v.until, now + 0.9)
          v.src!.stop(now + 0.9)
        }
      this.done[W] = now
      this.who = -1
      this.free = now + 0.15
      return
    } // already the next one: the last one makes room
    if (W >= 0 && A && !quiet) {
      if (!P[W].loop && !P[W].every && now - this.since > this.lasts) this.give(W, now)
      return
    } // from above it goes on as long as somebody looks
    if (W >= 0) {
      if (now - this.since > P[W].turn || quiet || this.loud(P[W].x, P[W].y, P[W].r, P[W].reach) <= 0) {
        this.done[W] = now
        this.who = -1
        this.free = now + 1.2
      }
      return
    }
    if (quiet || now < this.free) return
    let best = this.inside ? 0.4 : 0.13,
      w = -1
    if (this.shown !== null) {
      if (this.shown !== this.heard) {
        this.heard = this.shown
        w = this.shown ? P.findIndex(p => p.id === this.shown && (p.turn > 0 || A)) : -1
        if (w >= 0) this.give(w, now)
      }
      return
    }
    this.heard = ''
    for (let i = 0; i < P.length; i++) {
      if (!P[i].turn || this.done[i] >= 0 || this.soon.includes(P[i].id)) continue
      const l = this.loud(P[i].x, P[i].y, P[i].r, P[i].reach)
      if (l > best) {
        best = l
        w = i
      }
    }
    if (w >= 0) this.give(w, now)
  }
  private shown: string | null = null
  private heard = ''
  private soon: readonly string[] = []
  /** The camera is out at a stop: shown is the place in the picture ('' = none yet), and only that one gets its turn. null = no stop. soon: places of the next stop; the cab does not use up their turn on the way there. */
  visit(shown: string | null, soon: readonly string[] = []): void {
    this.shown = shown
    this.soon = soon
  }
  /** From above: the company in the middle of the picture (null: none is large enough), and how large it is, 0 to 1. on: the picture is one from above. */
  above(on: boolean, id: string | null, k: number): void {
    this.aloft = on
    this.over = on && id !== null ? this.places.findIndex(p => p.id === id) : -1
    this.k = this.over < 0 ? 0 : k
    if (this.over >= 0) this.fetch(this.over)
  }
  private gain(p: Place): number {
    return LEVEL.own * (this.aloft ? (p.over ?? p.gain) : p.gain)
  }
  private give(i: number, now: number): void {
    const p = this.places[i]
    this.who = i
    this.since = now
    this.said = 0
    this.times[i]++
    this.fetch(i)
    let first = 99
    for (const [, e, m] of p.when ?? []) first = Math.min(first, (((m - this.t) % e) + e) % e)
    // is the movement about to come? Then the sound waits for it, else one of the lists
    this.timed =
      first <
      (this.aloft ? 2 : p.r < 10 ? 0.3 /* in the row of startups each is in the picture for a second only */ : 0.9)
    const L = p.says?.[(this.times[i] - 1) % p.says.length],
      q = L?.[L.length - 1]
    this.lasts = this.timed
      ? 5
      : p.event
        ? 4.6 + 0.9 * this.rnd()
        : q
          ? q[0] + (CUTS[q[1]]?.len ?? 1) + 0.4 + 1.6 * this.rnd()
          : 7
    if (p.every && ((((p.phase ?? 0) * p.every - this.t) % p.every) + p.every) % p.every > 0.4)
      this.speak(i, p.tick![0], this.gain(p), 1, true) /* one at once, then its rhythm */
    if (this.places[i].event) this.begin?.(this.places[i].id)
  }

  private wish = -1
  /** The visitor has asked for something: nature steps back for it. */ clicked(): void {
    this.wish = this.ctx.currentTime + 3
  }
  /** has this place a sound at all? */ private speaks(i: number): boolean {
    return this.gain(this.places[i]) > 0
  }

  /** The opening: seconds since it began, every picture while it runs. Notes are set a moment ahead, so that an uneven picture rate is not heard. -1 = skipped: everything of it dies away; -2 = it ran to its end: the last hit rings on. */
  opening(at: number): void {
    const now = this.ctx.currentTime
    if (this.live) {
      if (this.live.state !== 'running') this.goes = false
      else if (now > this.seen && !this.goes) {
        this.goes = true
        if (this.wanted) this.load() /* whoever allowed it, and however late the browser says so */
      }
      this.seen = now
    }
    if (at < 0) {
      if (this.opened >= 0) {
        const over = at === -2 || this.opened > ENDS
        /* over: the last hit rings on over the closed door. Skipped: it fades within 1.5 s */ this.opened = -1
        this.hush = 1
        for (const v of this.voices)
          if (v.of === -2 && v.until > now && !(over && v === this.band)) {
            const s = v === this.band ? 1.7 : 0.4
            v.gain.gain.cancelScheduledValues(now)
            v.gain.gain.setTargetAtTime(0, now, s / 4.5)
            v.until = Math.min(v.until, now + s)
            v.src?.stop(now + s)
          }
        this.band = null
        this.forget('opening')
      }
      return
    }
    if (this.opened < 0 || at < this.opened - 0.2) {
      this.next = 0
      while (this.next < this.notes.length && this.notes[this.next].t < at - 0.03) this.next++
      this.band = null
      this.cued.fill(0)
    }
    const end = this.notes.length ? this.notes[this.notes.length - 1].t : 0
    const waits =
      at < this.opened + 1e-3 &&
      at >=
        STANDS /* the finished city waits for its last houses: the music goes on, and joins the picture again when that goes on */
    if (waits) this.waited = true
    this.opened = at
    this.hush = at < Math.min(end, CHORD) ? 0.3 : at < end + 1 ? 0.55 : 0.99
    if (this.wanted && !this.asked.has('opening'))
      this.want('opening') /* also while the browser still waits for a touch: then it can join in at once */
    if (!waits && !this.still) this.waited = false
    if (this.still) {
      while (this.next < this.notes.length && this.notes[this.next].t < at) this.next++
      return
    }
    const c = this.clips.get('opening')
    if (c && at < c.len - 0.5) {
      if (this.band && !waits && Math.abs(now - this.bandFrom - at) > 0.35) {
        this.band.gain.gain.setTargetAtTime(0, now, 0.06)
        this.band.until = now + 0.4
        this.band.src?.stop(now + 0.4)
        this.band = null
      } // the picture stood still for a moment: the band joins it again
      if (!this.band && !waits) {
        const v = this.start('opening', 'front', LEVEL.opening, 0, 1, 3, at)
        if (v) {
          this.band = v
          this.bandFrom = now - at
          v.of = -2
        }
      }
    }
    // every sound hangs on the music as soon as that plays: where the picture stumbles it follows the music too (lead)
    const here = this.band && !waits ? now - this.bandFrom : at
    for (; this.next < this.notes.length && this.notes[this.next].t < here + 0.12; this.next++) {
      const n = this.notes[this.next]
      if (here - n.t > LATE) continue
      const v = this.start(
        n.sound,
        'front',
        n.gain * LEVEL.note,
        Math.max(0, n.t - here),
        n.rate,
        n.sound.startsWith('pop') || n.sound.startsWith('knock') ? 1 : 2,
      )
      if (v) {
        v.of = -2
        v.pan?.pan.setValueAtTime(n.side, Math.max(now, v.start - 0.001))
      }
    }
    // the short flight: quietly under the music, from the whole picture and not from one side. What is long is joined at its place inside, what is short sounds only at its moment
    this.cues.forEach(([t, name], i) => {
      if (this.cued[i] || here < t - 0.12) return
      const file = name === 'tick' || name === 'zero' ? EVENTS[name].sounds[0] : name,
        long = name === file,
        rate = long ? 1.3 : 1,
        late = Math.max(0, here - t),
        len = (CUTS[file]?.len ?? 0) / rate
      if (late > (long ? len - 1 : LATE)) {
        this.cued[i] = 1
        return
      }
      if (!this.clips.has(file)) return
      this.cued[i] = 1
      const v = this.start(file, 'front', LEVEL.under * (long ? 1 : 0.8), Math.max(0, t - here), rate, 3, late * rate)
      if (v) v.of = -2
    })
  }
  /** The picture of the opening follows its music, not the other way round. at: second of the picture. Gives what has to be added to it for this picture: a breath where the two are a little apart, all of it when the picture has fallen far behind (slow computer); it never jumps back. */
  lead(at: number, dt: number): number {
    const v = this.band
    if (!v || this.waited || this.still || v.until < this.ctx.currentTime || this.ctx.currentTime < v.start) return 0
    const d = this.ctx.currentTime - this.bandFrom - this.delay() - at
    return d > 0.12 ? d : Math.max(-0.2 * dt, Math.min(0.2 * dt, d * 0.06))
  }
  /** One of the many flights that go on by the way; close to the pad it comes forward. */
  afar(name: 'tick' | 'zero' | 'steam' | 'liftoff' | 'burn', x: number, y: number, wait: number, above: boolean): void {
    if (this.still) return
    const e = EVENTS[name],
      near = Math.min(1, this.loud(x, y, 50, 200) * 2.2),
      far = LEVEL.far[above ? 1 : 0],
      v = this.start(
        e.sounds[0],
        'world',
        e.gain * (far + (LEVEL.far[2] - far) * near),
        wait,
        1,
        name === 'steam' ? 0 : 1,
      )
    if (v) this.put(v, x, y, e.r, e.reach)
  }
  /** Something happens at a place. Without a place: right here. from: so many seconds of it are over already (launch).
   *  launch, launch-stop, birds, puff, door-open, door-close, and the parts of the launch. false = no sound for it */
  play(event: string, x = NaN, y = NaN, from = 0): boolean {
    if (event === 'launch') {
      this.sx = x
      this.sy = y
      const o = Math.max(0, this.t) - from
      let end = 0
      this.flight.forEach((f, k) => {
        this.show[k] = f[0] < from - 0.3 ? -1 : f[0] + o
        end = Math.max(end, f[0] + o)
      })
      this.flying = end + 2.5
      return true
    }
    if (event === 'launch-stop') {
      this.show.fill(-1)
      this.flying = -1
      const n = this.ctx.currentTime
      for (const v of this.voices)
        if (
          v.until > n &&
          ['liftoff', 'burn', 'cheer', 'fanfare', 'steam', 'countdown-tick', 'countdown-zero'].includes(v.name)
        ) {
          v.gain.gain.cancelScheduledValues(n)
          v.gain.gain.setTargetAtTime(0, n, 0.15)
          v.placed = false
          v.until = Math.min(v.until, n + 0.9)
          v.src?.stop(n + 0.9)
        }
      return true
    }
    const e = EVENTS[event]
    if (!e) return false
    if (this.still) return true
    let more = 1
    if (e.of) {
      const now = this.ctx.currentTime,
        i = this.places.findIndex(p => p.id === e.of)
      if (i >= 0 && i !== this.who) {
        if (
          this.who < 0 &&
          this.done[i] < 0 &&
          this.flying < 0 &&
          this.hush === 1 &&
          now >= this.free &&
          (this.shown === null || this.shown === e.of) &&
          this.loud(x, y, e.r, e.reach) > (this.inside ? 0.3 : 0.1)
        ) {
          this.who = i
          this.since = now
          this.said = 99
          this.times[i]++
        } else more = 0.3
      }
    }
    this.fire(
      e,
      e.sounds[Math.floor(this.rnd() * e.sounds.length)],
      x,
      y,
      more,
      1 + (this.rnd() * 2 - 1) * (e.vary ?? 0),
      0,
      more === 1 && !!e.of,
    )
    return true
  }
  private fire(
    e: Event,
    sound: string,
    x: number,
    y: number,
    more: number,
    rate: number,
    wait: number,
    turn = false,
  ): void {
    const here = Number.isNaN(x),
      door = sound.startsWith('door')
    if (!here && this.loud(x, y, e.r, e.reach) < 0.004) return
    const v = this.start(
      sound,
      door && this.inside ? 'front' : 'world',
      e.gain * more * (turn ? LEVEL.own : 1),
      wait + (e.late && !here ? Math.hypot(x - this.lx, y - this.ly, this.lz) / AIR : 0),
      rate,
      e.rank,
    )
    if (v && !here) {
      v.turn = turn
      this.put(v, x, y, e.r, e.reach)
    }
  }
  /** voices in use now */ get busy(): number {
    const n = this.ctx.currentTime
    let c = 0
    for (const v of this.voices) if (v.src && v.until > n) c++
    return c
  }

  // ------ voices
  private loud(x: number, y: number, r: number, reach: number): number {
    if (this.over >= 0) {
      const p = this.places[this.over]
      if ((p.x - x) ** 2 + (p.y - y) ** 2 < (p.r + 14) ** 2) return this.k
    }
    const d = Math.max(0, Math.hypot(x - this.lx, y - this.ly, Math.max(0, this.lz - 4)) - r),
      q = 1 - d / reach
    return q <= 0 ? 0 : q * q
  }
  /** Loudness, side and colour of a voice from where the ears are. In its turn a place is heard clearly from wherever the camera stands. */
  private aim(v: Voice, now: number, tau: number): void {
    let g = v.base,
      side = 0,
      tone = 9000
    if (v.placed) {
      const dx = v.x - this.lx,
        dy = v.y - this.ly,
        d = Math.hypot(dx, dy),
        l = this.loud(v.x, v.y, v.r, v.reach),
        a = Math.atan2(dy, dx) - this.lh,
        wide = d / (d + v.r + 6),
        back = d > 1 ? 0.5 - 0.5 * Math.cos(a) : 0
      g *= (v.turn ? Math.pow(l, 0.3) * (this.inside ? LEVEL.through : 1) : l) * (1 - 0.2 * back * wide)
      side = -Math.sin(a) * wide * 0.8
      tone = (1800 + 8200 * Math.sqrt(l)) * (1 - 0.3 * back * wide)
    } else if (v.bus === 'front' && !v.src?.loop) return
    this.set(v, now, tau, g, side, tone)
  }
  private set(v: Voice, now: number, tau: number, g: number, side: number, tone: number): void {
    if (tau <= 0) {
      v.gain.gain.cancelScheduledValues(now)
      v.gain.gain.setValueAtTime(g, now)
      v.low.frequency.cancelScheduledValues(now)
      v.low.frequency.setValueAtTime(tone, now)
      if (v.pan) {
        v.pan.pan.cancelScheduledValues(now)
        v.pan.pan.setValueAtTime(side, now)
      }
    } else {
      if (Math.abs(g - v.last) > 0.01 * (v.last + 0.02)) v.gain.gain.setTargetAtTime(g, now, tau)
      else g = v.last
      if (Math.abs(tone - v.tone) > 0.03 * v.tone) v.low.frequency.setTargetAtTime(tone, now, tau)
      else tone = v.tone
      if (v.pan && Math.abs(side - v.side) > 0.015) v.pan.pan.setTargetAtTime(side, now, tau)
      else side = v.side
    }
    v.last = g
    v.tone = tone
    v.side = side
  }
  private put(v: Voice, x: number, y: number, r: number, reach: number): void {
    v.placed = true
    v.x = x
    v.y = y
    v.r = r
    v.reach = reach
    this.aim(v, Math.max(this.ctx.currentTime, v.start - 0.001), 0)
  } // a voice that starts later keeps what it has until then
  /** Takes a free voice; when all are busy the oldest of the least important ones, which dies away within 24 ms first. Only one on the same way out: changing the way would cut it off. */
  private start(
    name: string,
    bus: Bus,
    gain: number,
    wait: number,
    rate: number,
    rank: number,
    from = 0,
  ): Voice | null {
    if (SWITCH[name] === false) return null
    const b = this.clips.get(name)
    if (!b) return null
    const now = this.ctx.currentTime
    let v: Voice | null = null,
      taken = false
    for (let i = FIRST; i < VOICES; i++)
      if (this.voices[i].until <= now) {
        v = this.voices[i]
        break
      }
    if (!v) {
      for (let i = FIRST; i < VOICES; i++) {
        const q = this.voices[i]
        if (q.bus === bus && q.rank <= rank && (!v || q.rank < v.rank || (q.rank === v.rank && q.start < v.start)))
          v = q
      }
      if (!v && rank === 1 && this.opened >= 0)
        for (let i = FIRST; i < VOICES; i++) {
          const q = this.voices[i]
          if (q.bus === bus && q.rank === 2 && now - q.start > 0.4 && (!v || q.start < v.start)) v = q
        }
      /* full bars of the opening: a tone that has almost died away makes room */ if (
        !v ||
        (v.rank === rank && rank < 1)
      )
        return null
      taken = true
    }
    if (taken) {
      v.gain.gain.cancelScheduledValues(now)
      v.gain.gain.setTargetAtTime(0, now, 0.003)
      v.src!.stop(now + 0.024)
      wait = Math.max(wait, 0.026)
    }
    this.run(v, name, b, bus, gain, now, now + wait, rate, from, false)
    v.rank = rank
    return v
  }
  /** Every sound is a piece of a longer file. Endless ones turn between two points inside the file; before and after them the same sound goes on, so no browser can put a hole there. */
  private run(
    v: Voice,
    name: string,
    c: Clip,
    bus: Bus,
    gain: number,
    now: number,
    at: number,
    rate: number,
    offset: number,
    loop: boolean,
  ): void {
    const s = this.ctx.createBufferSource()
    s.buffer = c.b
    s.loop = loop
    if (loop) {
      s.loopStart = c.at
      s.loopEnd = c.at + c.len
    }
    s.playbackRate.value = rate
    s.connect(v.low)
    v.to(bus, this.bus[bus])
    v.src = s
    v.name = name
    v.base = gain * c.gain
    v.placed = false
    v.of = -1
    v.turn = false
    v.start = at
    v.until = loop ? Infinity : at + (c.len - offset) / rate + 0.02
    v.rank = 0
    this.set(v, Math.max(now, at - 0.001), 0, loop ? 0 : v.base, 0, 9000)
    if (offset > 0 && !loop) {
      v.gain.gain.setValueAtTime(0, at)
      v.gain.gain.setTargetAtTime(v.base, at, 0.05)
    }
    if (loop) s.start(at, c.at + offset)
    else s.start(at, c.at + offset, c.len - offset)
  }

  // ------ ten times a second: beds, endless places, everything that moves past
  private listen(now: number): void {
    const I = this.inside,
      V = this.voices,
      up = Math.min(1, Math.max(0, (this.lz - 25) / 90)),
      v = Math.min(1.6, Math.abs(this.speed) / 10)
    if (this.wasInside !== I) {
      const first = this.wasInside === null
      this.wasInside = I
      const tau = first ? 0.001 : I ? 0.16 : 0.22
      this.wall.frequency.setTargetAtTime(I ? 1300 : 9000, now, tau)
      this.wallGain.gain.setTargetAtTime(I ? 0.5 : 1, now, tau)
    }
    const aside =
        (this.who >= 0 && this.speaks(this.who)) || now < this.wish
          ? LEVEL.aside
          : 1 /* nature steps back while a company speaks */,
      wet = this.river(),
      [wx, wd] = [this.wx, wet] /* side of the water and how far */,
      G = this.ground?.at(this.lx, this.ly),
      trees = G?.trees ?? 0.5,
      dry = G?.dry ?? 0,
      road = G?.street ?? 0.5
    const duck = aside < 1 ? LEVEL.duck : 1
    // the wind breathes: an even hiss tires the ear
    const T = now * 2 * Math.PI,
      breath = 0.62 + 0.24 * Math.sin(T / 11.3) + 0.14 * Math.sin(T / 4.9 + 1.3),
      far = 1 - 0.2 * up
    for (let i = 0; i < BEDS.length; i++) {
      const n = BEDS[i],
        q = V[i]
      if (!q.src) {
        const b = this.clips.get(n)
        if (!b) continue
        this.run(q, n, b, n === 'cab' ? 'front' : 'world', 1, now, now, 1, this.rnd() * b.len * 0.9, true)
        q.last = 0
      }
      let g = LEVEL[n],
        side = 0,
        tone = 9000
      if (n === 'birds-park') g *= (0.3 + 0.7 * trees) * (1 - 0.6 * dry) * far
      else if (n === 'leaves-wind') {
        g *= (0.3 + 0.7 * Math.max(trees, dry)) * breath
        tone = 3200
      } else if (n === 'crickets-soft') g *= dry * (1 - up)
      else if (n === 'street') {
        g *= road * (1 - up) ** 2
        tone = 4200
      } else if (n === 'bay-water') {
        const l = Math.max(0, 1 - Math.hypot(wd, (this.lz - 2) * 0.8) / 95)
        g *= l * Math.sqrt(l)
        side = wx * Math.min(0.6, wd / 30)
        tone = 1500 + 5000 * l
      } else {
        const near = Math.max(0, 1 - this.lz / 14)
        g *= (I ? 1 : 0.12 * near) * Math.min(1.3, Math.abs(this.speed) / 12) ** 1.4
        q.src!.playbackRate.setTargetAtTime(0.88 + 0.16 * v, now, 0.25)
        tone = I ? 600 + 160 * Math.abs(this.speed) : 1100
      }
      this.set(
        q,
        now,
        n === 'cab' ? 0.18 : 0.4,
        g * q.base * (n === 'cab' ? this.hush * duck : this.hush * aside * (this.flying >= 0 ? 0.7 : 1)),
        side,
        tone,
      )
    }
    if (SWITCH.hum) {
      this.hum ??= new Hum(this.ctx, this.master)
      this.hum.step(
        now,
        Math.min(0.5, Math.max(0.02, now - this.humAt)),
        this.speed,
        (I ? 1 : 0.1 * Math.max(0, 1 - this.lz / 14)) * this.hush * duck,
        LEVEL.hum,
      )
      this.humAt = now
    }
    for (let i = 0; i < this.places.length; i++) {
      const p = this.places[i]
      if (
        !this.got[i] &&
        (this.soon.includes(p.id) || p.id === this.shown || this.loud(p.x, p.y, p.r, p.reach * 1.8) > 0)
      )
        this.fetch(i)
      if (!p.loop) continue
      const near = this.loud(p.x, p.y, p.r, p.reach),
        mine = this.who === i,
        l = this.flying >= 0 && !this.aloft ? 0 : near * this.hush * (mine ? 1 : this.who >= 0 ? 0.5 : 1)
      let q = this.holds[i]
      if (q && (l <= 0 || (!mine && !p.soft && q.last < 0.002))) {
        q.gain.gain.setTargetAtTime(0, now, 0.08)
        q.src!.stop(now + 0.6)
        q.until = now + 0.6
        this.holds[i] = null
        continue
      }
      if (!q && l > 0 && (mine || p.soft)) {
        const b = this.clips.get(p.loop)
        if (b)
          for (let k = BEDS.length; k < FIRST; k++)
            if (V[k].until <= now) {
              q = V[k]
              break
            }
        if (!q || !b) continue
        this.loopAt(q, p, b, now)
        this.holds[i] = q
      }
      if (q && mine && STEP[p.loop] && now - this.syncAt > 2 && Math.abs(this.drift(now, STEP[p.loop])) > 0.035) {
        const b = this.clips.get(p.loop)!
        for (let k = BEDS.length; k < FIRST; k++)
          if (V[k].until <= now) {
            q.gain.gain.setTargetAtTime(0, now, 0.03)
            q.src!.stop(now + 0.25)
            q.until = now + 0.25
            q = V[k]
            this.loopAt(q, p, b, now)
            this.holds[i] = q
            break
          }
      }
      if (q) {
        q.turn = mine
        q.base =
          this.clips.get(p.loop)!.gain *
          (mine ? this.gain(p) : p.soft * (this.who >= 0 ? 0.5 : 1) * (this.flying >= 0 ? 0 : 1))
        this.aim(q, now, mine ? 0.18 : 0.5)
      }
    }
    for (let i = FIRST; i < VOICES; i++) {
      const q = V[i]
      if (q.placed && q.until > now && q.start <= now) this.aim(q, now, 0.07)
    }
    // one bird at a time, far apart, from somewhere near; by the water a gull
    if (this.t >= this.birdAt || this.t < this.birdAt - 26) {
      this.birdAt = this.t + 8 + 17 * this.rnd()
      if (this.hush === 1 && this.flying < 0 && this.who < 0) {
        const sea = wd < 90 && this.rnd() < 0.45,
          n = sea ? 'gull-far' : BIRDS[Math.floor(this.rnd() * BIRDS.length)]
        if (sea || this.rnd() < 0.25 + trees) {
          const a = this.rnd() * Math.PI * 2,
            d = 12 + 26 * this.rnd(),
            z = this.lz > 40,
            q = this.start(
              n,
              'world',
              (sea ? 0.5 : 0.42) * (0.6 + 0.5 * this.rnd()) * (z ? 0.5 : 1),
              0,
              0.96 + 0.08 * this.rnd(),
              0,
            )
          if (q && !z) this.put(q, this.lx + Math.cos(a) * d, this.ly + Math.sin(a) * d, 8, 70)
        }
      }
    }
  }
  /** The beat starts in the middle, exactly where the page time is: the disc and the drum hit together. */
  private loopAt(v: Voice, p: Place, b: Clip, now: number): void {
    const L = STEP[p.loop!] ?? b.len,
      o = STEP[p.loop!] ? (((this.t + this.delay()) % L) + L) % L : this.rnd() * L
    this.run(v, p.loop!, b, 'world', 0, now, now, 1, Math.min(o, b.len - 0.001), true)
    v.placed = true
    v.x = p.x
    v.y = p.y
    v.r = p.r
    v.reach = p.reach
    v.start = now
    if (STEP[p.loop!]) {
      this.syncAt = now
      this.syncFrom = o - now
    }
  }
  private syncFrom = 0
  private humAt = 0
  /** The cab comes to a stop: heard also in the moment the camera leaves it. */ chime(): void {
    if (!this.still && SWITCH.chime !== false) this.start('chime', 'front', 0.16, 0.05, 1, 2)
  }
  /** A small sound of the visitor's own cab; it is heard only inside. */
  cab(name: 'chime' | 'joint' | 'blink-on' | 'blink-off', gain: number, wait = 0): void {
    if (!this.still && this.inside && SWITCH[name.startsWith('blink') ? 'blinker' : name] !== false)
      this.start(name, 'front', gain, wait, 1, 2)
  }
  /** seconds between script and ear */ private delay(): number {
    const c = this.live as (AudioContext & { outputLatency?: number }) | null
    const d = c ? c.outputLatency || c.baseLatency || 0 : 0
    return d < 0.3 ? d : 0
  }
  private drift(now: number, L: number): number {
    const d = (this.syncFrom + now - this.t - this.delay()) % L
    return d > L / 2 ? d - L : d < -L / 2 ? d + L : d
  }
  private wx = 0
  /** metres to the water, 0 on it; sets the side it lies on */
  private river(): number {
    const w = this.water,
      n = w.length
    let best = 1e9,
      bx = 0,
      by = 0,
      on = false
    const X = this.lx,
      Y = this.ly
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = w[j][0],
        ay = w[j][1],
        dx = w[i][0] - ax,
        dy = w[i][1] - ay,
        u = Math.max(0, Math.min(1, ((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy || 1))),
        px = ax + dx * u - X,
        py = ay + dy * u - Y,
        d = px * px + py * py
      if (d < best) {
        best = d
        bx = px
        by = py
      }
      if (w[i][1] > Y !== ay > Y && X < (dx * (Y - ay)) / (dy || 1e-9) + ax) on = !on
    }
    this.wx = -Math.sin(Math.atan2(by, bx) - this.lh)
    return n ? (on ? 0 : Math.sqrt(best)) : 1e9
  }
}
export const create = (ctx: BaseAudioContext, o: Options): Sound => new Sound(ctx, o)
