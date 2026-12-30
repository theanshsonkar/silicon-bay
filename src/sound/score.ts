import { rand } from './clock.ts'
import { CUTS } from './cuts.ts'
/** The opening as a list of notes, worked out from the building sites of the picture: the same numbers let the houses grow and the sounds pop. The band plays along from a file ('opening'); chord and form stand here only as far as the pops need them.
 *  Everything lands in the next sixteenth of the bar and on a tone of the chord that is sounding, so that a hundred houses are one piece of music. */
export interface Site {
  building: string
  kind: string
  start: number
  seconds: number
  floors: number
  x: number
  y: number
}
export interface Note {
  t: number
  sound: string
  /** how much faster than recorded */ rate: number
  gain: number
  /** -1 left to 1 right in the picture */ side: number
  /** seconds the picture is ahead */ after: number
}
/** the letters go down into the park: when, and how long it takes */ export interface Sink {
  from: number
  seconds: number
}
export const /** the music of the opening: 120 beats a minute, first beat at second 0 */ BEAT = 0.5,
  STEP = BEAT / 4,
  /** the name stands: its full hit, first beat of bar 5 */ CHORD = 16 * BEAT
/** the next place in the bar: at most 40 ms before the picture, at most 85 ms after it */
export const grid = (t: number, step = STEP): number => Math.ceil((t - 0.04) / step) * step
/** tones of the pops, bar by bar as the band plays */ const BARS = [
  [62, 69, 74, 81],
  [62, 67, 74, 79],
  [62, 69, 74, 81],
  [62, 67, 74, 79],
  [62, 69, 74, 81],
  [62, 67, 74, 79],
  [62, 69, 74, 81],
  [62, 69, 74, 81],
] /* the piece is in D: only D, A and G, which fit all of it */
/** the letters, upwards; with fewer letters the run begins later, it always ends on the last tone */ export const LETTERS =
  [62, 65, 67, 69, 72, 74, 77, 79, 81, 84, 86]
/** and down again */ const DOWN = [84, 81, 77, 79, 74, 72, 69, 72, 67, 65, 62]
const POPS = Object.keys(CUTS).filter(n => n.startsWith('pop'))
/** What moves when in the bridge, as share of its time: two towers out of the water, cables, pieces of the deck from both banks, closed in the middle (order of its groups, show/rise.ts) */
export const SPAN = {
  splash: 0.03,
  towers: [0.25, 0.31],
  cable: 0.36,
  deck: [0.54, 0.58, 0.62, 0.66, 0.7, 0.74, 0.78],
  closed: 0.82,
}
const bend = (tone: number, sound: string): number => 2 ** ((tone - CUTS[sound].tone!) / 12)
export function score(sites: readonly Site[], sink?: Sink, seed = 11): Note[] {
  const out: Note[] = [],
    r = rand(seed),
    some = (a: number): number => (r() * 2 - 1) * a,
    side = (x: number, y: number): number => Math.max(-0.8, Math.min(0.8, (x + y) / 330))
  const add = (t: number, seen: number, sound: string, gain: number, where: number, tone?: number): void => {
    out.push({
      t: Math.max(0, t + some(0.006)),
      sound,
      rate: (tone === undefined ? 1 : bend(tone, sound)) * 2 ** (some(0.14) / 12),
      gain: gain * (1 + some(0.12)),
      side: Math.max(-0.9, Math.min(0.9, where + some(0.08))),
      after: t - seen,
    })
  }
  /** marimba: the recorded tone that lies nearer, in two strengths */ const bar = (
    t: number,
    seen: number,
    tone: number,
    gain: number,
    where: number,
  ): void => {
    const n = (tone < 71 ? 'low' : 'high') + (gain > 0.5 ? 2 : 1)
    add(t, seen, n, gain, where, tone)
  }
  // the letters: a run upwards while they land
  const title = sites
      .filter(s => s.kind === 'title')
      .map(s => ({ s, t: s.start + s.seconds * 0.9 }))
      .sort((a, b) => a.t - b.t),
    T = STEP / 2,
    from = title.length ? Math.round(title[0].t / T) : 0,
    even = title.length > 1 && Math.abs((title[title.length - 1].t - title[0].t) / (title.length - 1) / T - 1) < 0.3
  let last = -1
  title.forEach((l, i) => {
    const k = even ? from + i : Math.max(last + 1, Math.round(l.t / T))
    last = k
    bar((k * STEP) / 2, l.t, LETTERS[Math.max(0, LETTERS.length - title.length + i)], 0.42 + 0.045 * i, -0.5 + 0.1 * i)
  })
  const first = title.length ? title[0].t - 0.1 : 1e9,
    stand = (last * STEP) / 2 + 0.1
  // houses and companies: the most important one of every place in the bar, on whole eighths two of them
  const slots = new Map<number, { rank: number; side: number; at: number }[]>()
  for (const s of sites) {
    if (s.kind === 'title' || s.kind === 'thing') continue
    const rank = s.kind === 'company' ? 3 : s.kind === 'garage' ? 2 : 1,
      at = s.start + s.seconds * (rank > 1 ? 0.85 : 0.6),
      k = Math.max(1, Math.round(grid(at) / STEP))
    let q = slots.get(k)
    if (!q) slots.set(k, (q = []))
    q.push({ rank, side: side(s.x, s.y), at })
  }
  let take = 0
  for (const [k, q] of [...slots].sort((a, b) => a[0] - b[0])) {
    const t = k * STEP,
      tones = BARS[Math.min(BARS.length - 1, Math.floor(k / 16))],
      quiet = t > first && t < stand ? 0.4 : t > CHORD - 0.3 ? 0.6 : 1
    if (Math.abs(t - CHORD) < 0.1) continue
    q.sort((a, b) => b.rank - a.rank)
      .slice(0, k % 2 ? 1 : 2)
      .forEach((h, i) => {
        const tone = tones[(k * 3 + i * 2 + (r() < 0.25 ? 1 : 0)) % 4],
          v = [0, 0.42, 0.6, 0.95][h.rank] * (k % 4 ? 0.8 : 1) * (i ? 0.8 : 1) * quiet
        take = (take + 1 + Math.floor(r() * (POPS.length - 1))) % POPS.length
        const p = POPS[take],
          own = CUTS[p].tone!
        add(t, h.at, p, v, h.side, own + ((((tone - own + 6) % 12) + 12) % 12) - 6)
        if (h.rank === 3) bar(t, h.at, tone - 12 < 60 ? tone : tone - 12, 0.36 * quiet, h.side)
        else if (h.rank === 1 && k % 2 === 0) add(t, h.at, 'knock' + (1 + ((k / 2) % 2)), 0.14 * quiet, h.side)
      })
  }
  // the bridge
  for (const b of sites)
    if (b.kind === 'thing') {
      const at = (u: number): number => b.start + b.seconds * u,
        near = (u: number): number => Math.round(at(u) / STEP) * STEP,
        w = side(b.x, b.y)
      let was = 0
      add(at(SPAN.splash), at(SPAN.splash), 'splash', 0.75, w)
      SPAN.towers.forEach((u, i) => {
        const t = Math.max(was + STEP, near(u))
        was = t
        add(t, at(u), 'tower' + (1 + (i % 2)), 1, w + (i ? 0.15 : -0.15))
      })
      add(Math.max(was + STEP, near(SPAN.cable)), at(SPAN.cable), 'cable', 0.75, w)
      SPAN.deck.forEach((u, i) => {
        const t = near(u)
        if (t <= was + 0.01) return
        was = t
        const o = BARS[Math.min(BARS.length - 1, Math.floor(t / STEP / 16 + 1e-6))]
        add(t, at(u), 'knock' + (1 + (i % 2)), 0.45 + 0.05 * i, w + (i % 2 ? 0.2 : -0.2))
        bar(t, at(u), o[i % 4], 0.3 + 0.03 * i, w)
      })
      const t = Math.max(was + STEP, near(SPAN.closed))
      add(t, at(SPAN.closed), 'caught', 0.4, w)
      bar(t, at(SPAN.closed), 62, 0.6, w)
      bar(t, at(SPAN.closed), 69, 0.6, w)
    }
  // the letters sink
  if (sink && title.length) {
    add(sink.from, sink.from, 'sink', 0.55, 0)
    const a = sink.from + sink.seconds * 0.12,
      d = Math.max(STEP, (Math.round((sink.seconds * 0.72) / title.length / (STEP / 2)) * STEP) / 2)
    title.forEach((_, i) => {
      const t = grid(a) + i * d
      bar(t, t, DOWN[i % DOWN.length], 0.46 - 0.022 * i, 0.5 - 0.1 * i)
    })
  }
  return out.sort((a, b) => a.t - b.t)
}
