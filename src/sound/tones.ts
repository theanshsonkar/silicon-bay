import type { Clip } from './files.ts'
/** The small sounds of the cab that are worked out and not recorded. */
const make = (c: BaseAudioContext, seconds: number, f: (t: number, i: number) => number, gain: number): Clip => {
  const r = c.sampleRate,
    n = Math.ceil(seconds * r),
    b = c.createBuffer(1, n, r),
    a = b.getChannelData(0)
  let top = 0
  for (let i = 0; i < n; i++) {
    a[i] = f(i / r, i)
    top = Math.max(top, Math.abs(a[i]))
  }
  const end = Math.min(n, Math.round(0.01 * r))
  for (let i = 0; i < n; i++) a[i] *= (0.5 / top) * Math.min(1, (n - 1 - i) / end)
  return { b, at: 0, len: seconds, gain, loop: false, tone: 0 }
}
const TAU = 2 * Math.PI,
  bell = (t: number, f: number, fall: number): number =>
    t < 0
      ? 0
      : Math.min(1, t / 0.006) *
        Math.exp(-t / fall) *
        (Math.sin(TAU * f * t) +
          0.22 * Math.exp(-t / 0.12) * Math.sin(TAU * 2.01 * f * t) +
          0.07 * Math.exp(-t / 0.05) * Math.sin(TAU * 3.9 * f * t))
export function tones(c: BaseAudioContext, into: Map<string, Clip>): void {
  let s = 9,
    low = 0
  const noise = (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0
    return s / 2147483648
  }
  /* here we are: two soft bells, a fourth apart */ into.set(
    'chime',
    make(c, 1.5, t => bell(t, 587.3, 0.34) + 0.85 * bell(t - 0.19, 784, 0.42), 1),
  )
  /* the relay of the turning light: on, and a little deeper off */ into.set(
    'blink-on',
    make(c, 0.045, t => Math.exp(-t / 0.0045) * (Math.sin(TAU * 1750 * t) + 0.5 * noise()), 1),
  )
  into.set(
    'blink-off',
    make(c, 0.045, t => Math.exp(-t / 0.0055) * (Math.sin(TAU * 1240 * t) + 0.4 * noise()), 0.8),
  )
  /* one axle over a joint of the bridge */ into.set(
    'joint',
    make(
      c,
      0.2,
      t => {
        low += (noise() - low) * 0.045
        return (
          Math.min(1, t / 0.003) *
          (Math.exp(-t / 0.035) * (Math.sin(TAU * 74 * t) + 0.5 * Math.sin(TAU * 151 * t)) +
            2.2 * Math.exp(-t / 0.02) * low)
        )
      },
      1,
    ),
  )
}
/** The electric motor: three tones that follow the wheels. Runs all the time, silent while the cab stands. */
export class Hum {
  private o: OscillatorNode[] = []
  private g: GainNode[] = []
  readonly out: GainNode
  private low: BiquadFilterNode
  private v = 0
  private a = 0
  private last = 0
  constructor(c: BaseAudioContext, to: AudioNode) {
    this.out = c.createGain()
    this.out.gain.value = 0
    this.low = c.createBiquadFilter()
    this.low.type = 'lowpass'
    this.low.Q.value = 0.3
    this.low.frequency.value = 900
    this.low.connect(this.out)
    this.out.connect(to)
    for (const [type, k] of [
      ['triangle', 1],
      ['sine', 0.5],
      ['sine', 0.5],
      ['sine', 0.1],
    ] as const) {
      const o = c.createOscillator(),
        g = c.createGain()
      o.type = type
      o.frequency.value = 60
      g.gain.value = k
      o.connect(g)
      g.connect(this.low)
      o.start()
      this.o.push(o)
      this.g.push(g)
    }
  }
  /** speed in m/s, seconds since the last call, how much of it is heard (1 in the cab) */
  step(now: number, dt: number, speed: number, heard: number, level: number): void {
    const s = Math.abs(speed),
      q = Math.min(1, dt * 7)
    this.a += ((s - this.last) / Math.max(0.03, dt) - this.a) * Math.min(1, dt * 4)
    this.last = s
    this.v += (s - this.v) * q
    const v = this.v,
      a = Math.max(-1, Math.min(1, this.a / 2.2)),
      f = 52 + 15.5 * v
    // pulling: fuller; braking: thinner and higher, the motor gives back
    const push = Math.max(0, a),
      back = Math.max(0, -a),
      g =
        heard *
        level *
        Math.min(1, Math.max(0, v - 0.12) / 1.6) *
        (0.62 + 0.25 * Math.min(1, v / 14) + 0.55 * push + 0.3 * back)
    this.out.gain.setTargetAtTime(g, now, s < 0.12 ? 0.16 : 0.11)
    const F = [f, f * 2.003, f * 2.997, f * 6.02]
    for (let i = 0; i < 4; i++) this.o[i].frequency.setTargetAtTime(F[i], now, 0.07)
    this.g[2].gain.setTargetAtTime(0.34 + 0.3 * back, now, 0.2)
    this.g[3].gain.setTargetAtTime(0.05 + 0.1 * back + 0.05 * push, now, 0.2)
    this.low.frequency.setTargetAtTime(420 + 60 * v + 500 * back, now, 0.2)
  }
}
