import { expect, test } from 'vitest'
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { Show } from '../src/show/show.ts'
import { STAND } from '../src/show/growth.ts'
import { Ears } from '../src/sound/ears.ts'
import { FILES, CUTS } from '../src/sound/cuts.ts'
;(globalThis as any).window = { voice: {}, addEventListener() {} }
;(globalThis as any).document ??= { hidden: false, addEventListener() {} }
/** Sound that is allowed only in the middle of the opening: from then on everything fits the picture. The count: what should start, when it starts, or why not. A made-up phone: files at `line` MB/s, unpacked 120 times as fast as they play; a pretended AudioContext */
export function run(o: {
  tap: number
  line: number
  hitch?: [number, number][]
  end?: number
  hold?: number
  before?: number
  away?: number
}): any {
  let T = 0
  const due: [number, () => void][] = [],
    later = (s: number, f: () => void): void => {
      due.push([T + s, f])
    }
  const P = (): any => {
    const p: any = { value: 0 }
    for (const k of [
      'setValueAtTime',
      'setTargetAtTime',
      'cancelScheduledValues',
      'linearRampToValueAtTime',
      'exponentialRampToValueAtTime',
    ])
      p[k] = () => p
    return p
  }
  const node = (): any => ({
      connect() {},
      disconnect() {},
      gain: P(),
      frequency: P(),
      Q: P(),
      pan: P(),
      playbackRate: P(),
      detune: P(),
      start() {},
      stop() {},
    }),
    ctx: any = {
      state: 'suspended',
      sampleRate: 48000,
      currentTime: 0,
      baseLatency: 0.005,
      destination: {},
      resume: async () => {},
      suspend: async () => {},
      createBuffer: (c: number, n: number, r: number) => ({
        numberOfChannels: c,
        length: n,
        sampleRate: r,
        duration: n / r,
        getChannelData: () => new Float32Array(n),
      }),
      decodeAudioData: (d: any, yes: any) => {
        later(FILES[d.file].seconds / 120, () =>
          yes({
            numberOfChannels: 1,
            length: 10,
            sampleRate: 48000,
            duration: FILES[d.file].seconds,
            getChannelData: () => new Float32Array(10),
          }),
        )
      },
    }
  for (const k of [
    'Gain',
    'BiquadFilter',
    'StereoPanner',
    'WaveShaper',
    'BufferSource',
    'Oscillator',
    'DynamicsCompressor',
  ])
    ctx['create' + k] = node
  const files = (file: string): Promise<any> =>
      new Promise(y =>
        later(0.05 + FILES[file].bytes / 1e6 / o.line, () =>
          y({
            file,
            slice() {
              return this
            },
          }),
        ),
      ),
    map = readMap('city'),
    net = new Net(map),
    w = new World(map, { seed: 3, net }),
    s = new Show(w),
    r = new Rig(w, new Solid(map), s.growth)
  r.aspect = 0.46
  r.launch = (a, b) => s.forVisit(a, b)
  r.start('intro')
  const ears = new Ears(w, s, r, files),
    out: any = []
  ears.turn(true, ctx)
  const S: any = ears.sound,
    plan = (n: string, c: number): number => {
      let d = 99
      const L: [number, string][] = [
        ...S.notes.map((q: any) => [q.t, q.sound]),
        ...(
          S.cues ?? [
            [5, 'tick'],
            [6, 'tick'],
            [7, 'tick'],
            [8, 'zero'],
            [7.46, 'liftoff'],
            [12.7, 'burn'],
          ]
        ).map((q: any) => [q[0], ({ tick: 'countdown-tick', zero: 'countdown-zero' } as any)[q[1]] ?? q[1]]),
      ]
      for (const [t, m] of L) if (m === n && Math.abs(c - t) < Math.abs(d)) d = c - t
      return d
    },
    start = S.start.bind(S)
  S.start = (name: string, bus: string, gain: number, wait: number, rate: number, rank: number, from = 0) => {
    const v = start(name, bus, gain, wait, rate, rank, from)
    out.push({
      t: T,
      name,
      clock: r.clock,
      play: r.play,
      off:
        !v || r.play !== 'intro'
          ? NaN
          : name === 'opening'
            ? from - r.clock
            : /door/.test(name)
              ? NaN
              : plan(name, r.clock + wait - from / rate),
      what: v
        ? `at ${(r.clock + wait).toFixed(2)}${from ? ` from ${from.toFixed(2)}` : ''}`
        : S.clips.has(name)
          ? 'NO VOICE'
          : `NOT LOADED (${CUTS[name]?.file})`,
    })
    return v
  }
  const pass = async (dt: number): Promise<void> => {
    T += dt
    if (ctx.state === 'running') ctx.currentTime += dt
    for (const q of due.splice(0).sort((a, b) => a[0] - b[0]))
      if (q[0] <= T) q[1]()
      else due.push(q)
    for (let k = 0; k < 8; k++) await null
  }
  out.go = async () => {
    let on = false,
      held = 0
    const hit = [...(o.hitch ?? [])],
      end = o.end ?? 45
    for (let i = 0; i < (o.before ?? 3) * 60; i++) await pass(1 / 60) /* the start screen */
    const T0 = T
    while (T - T0 < end) {
      let dt = 1 / 60
      if (hit.length && r.clock > hit[0][0] && r.play === 'intro') dt = hit.shift()![1]
      await pass(dt)
      if (o.away && T - T0 >= o.away) {
        o.away = 0
        ctx.state = 'suspended'
        for (let i = 0; i < 200; i++) await pass(1 / 60)
        ctx.state = 'running'
      }
      if (!on && T - T0 >= o.tap) {
        on = true
        ctx.state = 'running'
        S.on()
      }
      const d = Math.min(dt, 0.06)
      w.advance(d)
      s.step(d, r)
      if (r.play === 'intro') {
        const b = r.clock
        r.clock += S.lead(b + d, d)
        if (o.hold && r.clock + d >= STAND && b < STAND + 0.001 && held < o.hold) {
          held += dt
          r.clock = STAND - d
        }
      }
      r.update(d)
      const n = S.next
      ears.step()
      if (ctx.state !== 'running')
        for (let k = n; k < S.next; k++)
          out.push({ t: T, name: S.notes[k].sound, clock: r.clock, play: r.play, what: 'not allowed yet (no touch)' })
    }
    return S
  }
  return out
}
const heard = (q: any): any[] => q.filter((e: any) => /^at /.test(e.what)),
  inOpening = (q: any): any[] => heard(q).filter(e => e.play === 'intro'),
  off = (q: any): number =>
    Math.max(
      ...inOpening(q)
        .filter(e => !isNaN(e.off))
        .map(e => Math.abs(e.off)),
    )
test('a tap in the middle of the opening: at most .4 s later everything is there and within 50 ms of the picture', async () => {
  for (const tap of [1, 4, 8, 12, 17]) {
    const q = run({ tap, line: 2, end: 24 })
    await q.go()
    const l = inOpening(q),
      band = l.filter(e => e.name === 'opening')
    console.log(`tap at ${tap}: ${l.length} sounds, at most ${(off(q) * 1000).toFixed(0)} ms off`)
    expect(band.length).toBe(1)
    expect(band[0].clock).toBeLessThan(tap + 0.1)
    expect(off(q)).toBeLessThan(0.05)
    expect(
      q.filter((e: any) => e.t > 3 + tap + 0.4 && /NOT LOADED|NO VOICE/.test(e.what)).map((e: any) => e.name),
    ).toEqual([])
    expect(l.filter(e => e.name === 'countdown-tick').length).toBe([5, 6, 7].filter(t => t > tap).length)
    expect(l.filter(e => e.name === 'countdown-zero').length).toBe(
      tap < 8 ? 1 : 0,
    ) /* what is short and over is left out */
    expect(l.filter(e => e.name === 'liftoff').length).toBe(tap < 13 ? 1 : 0)
    expect(l.filter(e => e.name === 'door-close').length).toBe(1)
  }
})
test('the page comes back from behind another one, and the picture waits for its houses: the music joins once, at its place', async () => {
  const a = run({ tap: 1, line: 2, end: 28, away: 6 })
  await a.go()
  expect(off(a)).toBeLessThan(0.05)
  expect(inOpening(a).filter(e => e.name === 'countdown-tick').length).toBe(3)
  const b = run({ tap: 1, line: 2, end: 28, hold: 4 })
  await b.go()
  const band = inOpening(b).filter(e => e.name === 'opening')
  expect(band.length).toBe(2)
  expect(band[1].clock).toBeGreaterThan(10.3)
  expect(band[1].clock).toBeLessThan(10.6)
  expect(off(b)).toBeLessThan(0.05)
})
