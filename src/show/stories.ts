import type { BuildingDef, Puff } from '../sim/mapformat.ts'
import type { Net } from '../sim/net.ts'
import { centroid, clamp, inPoly, polyDist, wrap } from '../sim/geom.ts'
/** Small scenes in front of the companies. Each is a function of the time alone: any moment can be asked for, nothing is counted or remembered.
 *  Own axes: u along the front, to the right for somebody who looks at the house; v away from the house; z up; heading 0 = +u, a quarter turn = towards the street. */
export const KINDS = [
  'person',
  'visor',
  'post',
  'roll',
  'truck',
  'box',
  'clip',
  'drone',
  'sock',
  'tent',
  'umbrella',
  'bucket',
  'robot',
  'dog',
] as const
export type Kind = (typeof KINDS)[number]
export interface Actor {
  readonly kind: Kind
  tint: number
  u: number
  v: number
  z: number
  h: number
  pitch: number
  sx: number
  sy: number
  sz: number
}
/** a word or a small picture over the scene */ export interface Sign {
  readonly puff: Puff
  label: number
  u: number
  v: number
  z: number
  size: number
  alpha: number
}
const HALF = Math.PI / 2,
  soft = (a: number, b: number, t: number): number => {
    const k = clamp((t - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)
  },
  /** 1 from a to b, softly on and off */ span = (a: number, b: number, t: number, e = 0.35): number =>
    Math.min(clamp((t - a) / e, 0, 1), clamp((b - t) / e, 0, 1)),
  hop = (a: number, n: number, t: number, high = 0.35, long = 0.45): number =>
    t < a || t > a + n * long ? 0 : high * Math.abs(Math.sin(((t - a) / long) * Math.PI))
type Way = readonly (readonly [t: number, u: number, v?: number])[]
const along = (w: Way, t: number, k: 1 | 2): number => {
  if (t <= w[0][0]) return w[0][k] ?? 0
  for (let i = 1; i < w.length; i++)
    if (t < w[i][0]) {
      const a = w[i - 1],
        b = w[i],
        q = (t - a[0]) / (b[0] - a[0]),
        x = a[k] ?? 0
      return x + ((b[k] ?? 0) - x) * q
    }
  return w[w.length - 1][k] ?? 0
}
/** Somebody walks a way: looks where he goes, stands facing `face`, bobs with every step. */
function go(a: Actor, w: Way, t: number, face = HALF): void {
  const u0 = along(w, t - 0.22, 1),
    v0 = along(w, t - 0.22, 2),
    u1 = along(w, t + 0.22, 1),
    v1 = along(w, t + 0.22, 2),
    d = Math.hypot(u1 - u0, v1 - v0)
  a.u = (u0 + u1 + 2 * along(w, t, 1)) / 4
  a.v = (v0 + v1 + 2 * along(w, t, 2)) / 4
  const k = clamp(d * 3, 0, 1)
  a.h = face + (d > 0 ? wrap(Math.atan2(v1 - v0, u1 - u0) - face) * k * k * (3 - 2 * k) : 0)
  a.z = Math.abs(Math.sin(t * 7)) * 0.06 * k
  a.pitch = 0
}
const size = (a: Actor, s: number): void => {
    a.sx = a.sy = a.sz = Math.max(0, s)
  },
  put = (a: Actor, u: number, v: number, z: number, x: number, y: number, h: number): void => {
    a.u = u
    a.v = v
    a.z = z
    a.sx = x
    a.sy = y
    a.sz = h
  },
  say = (s: Sign, u: number, v: number, z: number, alpha: number, big = 0.85): void => {
    s.u = u
    s.v = v
    s.z = z
    s.alpha = alpha
    s.size = big * (0.6 + 0.4 * alpha)
  }
interface Script {
  /** metres of free ground along the front */ long: number
  every: number
  cast: [Kind, number][]
  signs: Puff[]
  play(t: number, A: Actor[], S: Sign[], all: number): void
}
const WHITE = 0xffffff
export const SCRIPTS: Record<string, Script> = {
  // a very long thought is rolled out over the ground, looked at, and rolled up again
  scroll: {
    long: 16,
    every: 30,
    cast: [
      ['person', 0xd97757],
      ['roll', 0xf4ecdc],
      ['box', 0xfbf6ea],
    ],
    signs: [{ text: 'A long thought' }, { text: 'Page 1 of many' }],
    play(t, A, S) {
      const u = -6.5 + 13 * (soft(2, 9, t) - soft(20, 27, t)),
        back = t > 14.5
      go(
        A[0],
        [
          [2, -7.5],
          [9, 5.5],
          [14, 5.5],
          [15, 5.6, 1.1],
          [17, 7.6, 1.1],
          [18, 7.6],
          [20, 7.5],
          [27, -5.5],
          [28, -5.6, 1.1],
          [29.4, -7.5, 1.1],
          [30, -7.5],
        ],
        t,
      )
      if (!back) A[0].u = u - 1
      else if (t > 20 && t < 27) A[0].u = u + 1
      if (t > 20 && t < 27) A[0].h = Math.PI
      put(A[1], u, 0, 0, 1, 1, 0.6 + (0.4 * (6.5 - u)) / 13)
      A[1].h = 0
      put(A[2], (u - 6.5) / 2, 0, 0.015, Math.max(0.02, u + 6.5), 1.15, 0.03)
      say(S[0], 0, 0, 2.3, span(4, 9.5, t))
      say(S[1], 3.5, 0, 2.3, span(11, 18, t))
    },
  },
  // two who do everything the same way, mirrored
  twins: {
    long: 14,
    every: 18,
    cast: [
      ['person', 0x4285f4],
      ['person', 0xfbbc04],
    ],
    signs: [{ icon: 'star' }],
    play(t, A, S) {
      const w: Way = [
        [0, 5.8],
        [4, 0.55],
        [8.4, 0.55],
        [13, 5.8],
      ]
      go(A[0], w, t, Math.PI)
      A[0].z += hop(4.6, 2, t, 0.5) + hop(14.5, 3, t)
      if (t > 5.8 && t < 8) A[0].h += ((t - 5.8) / 2.2) * Math.PI * 4 * soft(5.8, 8, t)
      const a = A[0],
        b = A[1]
      b.u = -a.u
      b.v = a.v
      b.z = a.z
      b.h = Math.PI - a.h
      size(a, 1)
      size(b, 1)
      say(S[0], 0, 0, 2.2, span(4.7, 6, t), 0.8)
    },
  },
  // three strollers who see something else than we do, one of them very polite to a post
  headsets: {
    long: 13,
    every: 28,
    cast: [
      ['person', 0x3b7dd8],
      ['person', 0xe8a33d],
      ['person', 0x7a5cc4],
      ['visor', 0],
      ['visor', 0],
      ['visor', 0],
      ['post', 0x6b6f75],
    ],
    signs: [{ text: 'After you!' }, { text: 'No, after you!' }, { text: 'Shoo!' }],
    play(t, A, S) {
      go(
        A[0],
        [
          [0, -5.5],
          [4, -1],
          [15, -1],
          [15.8, -0.8, 0.7],
          [17.2, 0.8, 0.7],
          [18, 1.2],
          [21, 5],
          [22, 5, 0.75],
          [27.5, -5.2, 0.75],
          [28, -5.5],
        ],
        t,
        0,
      )
      A[0].pitch = 0.42 * (span(5.5, 7.5, t, 0.6) + span(10, 12, t, 0.6))
      go(
        A[1],
        [
          [0, 5.4],
          [9, 2.2],
          [13, 2.2],
          [26, 5.4],
        ],
        t,
        Math.PI,
      )
      A[1].h += span(9.5, 13, t) * Math.sin(t * 9) * 0.9
      go(
        A[2],
        [
          [0, 3.6, -0.1],
          [6, 4.2, -0.1],
          [14, 3.2, -0.1],
          [27, 3.6, -0.1],
        ],
        t,
        HALF,
      )
      A[2].h += Math.sin(t * 0.9) * 1.2
      A[2].z += hop(16, 3, t)
      for (let i = 0; i < 3; i++) {
        const a = A[i],
          b = A[i + 3]
        size(a, 1)
        b.u = a.u
        b.v = a.v
        b.z = a.z
        b.h = a.h
        b.pitch = a.pitch
        size(b, 1)
      }
      put(A[6], 0, 0, 0, 1, 1, 1)
      say(S[0], -1, 0, 2.2, span(5.5, 9, t))
      say(S[1], -1, 0, 2.2, span(10, 14.5, t))
      say(S[2], 2.2, 0, 2.2, span(9.5, 12.5, t))
    },
  },
  // cheerful pictures rain from above; somebody is prepared
  umbrella: {
    long: 8,
    every: 22,
    cast: [
      ['person', 0x39424e],
      ['umbrella', 0xd7433b],
    ],
    signs: [{ icon: 'smile' }, { icon: 'heart' }, { icon: 'star' }, { icon: 'smile' }],
    play(t, A, S) {
      go(
        A[0],
        [
          [0, -3.2],
          [3.4, 0],
          [13, 0],
          [16.5, 3.2],
          [17.5, 3.2],
          [22, -3.2],
        ],
        t,
      )
      size(A[0], 1)
      const o = soft(3.2, 4, t) * (1 - soft(13, 14, t))
      put(A[1], A[0].u, A[0].v, A[0].z, 0.08 + 0.92 * o, 0.08 + 0.92 * o, o > 0.01 ? 1 : 0)
      A[1].h = t * 0.4
      for (let i = 0; i < 4; i++) {
        const q = t - 4 - i * 2,
          fall = clamp(q / 1.5, 0, 1),
          off = clamp((q - 1.5) / 0.8, 0, 1),
          side = i % 2 ? 1 : -1
        say(
          S[i],
          side * (0.2 + off * 1.6),
          0,
          12 - 9.4 * fall * fall + off * (0.9 - 2.6 * off),
          q < 0 || off >= 1 ? 0 : Math.min(1, q * 4, (1 - off) * 4),
          0.75,
        )
      }
    },
  },
  // little trucks of everybody wait in line for one green box each
  chips: {
    long: 19,
    every: 20,
    cast: [
      ...[0xe05a47, 0x3b7dd8, 0xf2b63c, 0xffffff, 0x7a5cc4].map(c => ['truck', c] as [Kind, number]),
      ...[0, 1, 2, 3, 4].map(() => ['box', 0x76b900] as [Kind, number]),
    ],
    signs: [{ text: 'One each, please' }],
    play(t, A, S) {
      for (let i = 0; i < 5; i++) {
        const q = (t / 4 + i) % 5,
          n = Math.floor(q),
          f = q - n,
          m = n + soft(0, 0.42, f),
          u = -9 + m * 3.6,
          s = clamp(q * 5, 0, 1) * clamp((5 - q) * 5, 0, 1),
          T = A[i],
          B = A[i + 5]
        put(T, u, 0, 0, s, s, s)
        T.h = 0
        const a = n === 2 ? clamp((f - 0.45) / 0.4, 0, 1) : n > 2 ? 1 : 0,
          e = a * a * (3 - 2 * a)
        B.u = u - 0.28
        B.v = -1.3 * (1 - e)
        B.z = 0.55 + (1 - e) * 0.3 + Math.sin(e * Math.PI) * 0.9
        size(B, a > 0 ? 0.52 * s * Math.min(1, a * 5) : 0)
        B.h = 0
      }
      say(S[0], 1.6, 0, 2.4, span(6, 11, t))
    },
  },
  // a very large paper clip means well
  clip: {
    long: 16,
    every: 26,
    cast: [
      ['person', 0x5b8c5a],
      ['clip', 0xb9c0c8],
    ],
    signs: [{ text: 'Need help?' }, { text: 'I am fine!' }, { text: 'I can help you walk!' }, { text: 'Maybe later' }],
    play(t, A, S) {
      go(
        A[0],
        [
          [0, -6.4],
          [4, -2.6],
          [5.4, -2.6],
          [8.2, 1],
          [9, 1.2],
          [11, 6.4],
          [17, 6.4],
          [25, -6.4],
          [26, -6.4],
        ],
        t,
      )
      size(A[0], 1)
      const C = A[1]
      go(
        C,
        [
          [0, -5.6, -0.2],
          [2.6, -5.6, -0.2],
          [4.6, -3.7],
          [5.6, -3.7],
          [8.2, -0.1],
          [9, 0],
          [11, 3],
          [12.4, 3],
          [15.6, -3, -0.35],
          [18, -5.6, -0.35],
        ],
        t,
      )
      C.v = clamp(C.v, -0.35, 0)
      size(C, soft(2, 2.7, t) * (1 - soft(18, 18.7, t)))
      if (t < 12) C.z += hop(2.6, 20, t, 0.3, 0.45)
      C.pitch = 0.35 * span(12, 17.5, t, 1)
      say(S[0], C.u, C.v, 2.9, span(4.4, 6.6, t))
      say(S[1], A[0].u, 0, 2.2, span(6.6, 8.4, t))
      say(S[2], C.u, C.v, 2.9, span(8.6, 11.4, t))
      say(S[3], C.u, C.v, 2.7, span(12.4, 15.4, t))
    },
  },
  // a box in a box in a box
  parcels: {
    long: 7,
    every: 34,
    cast: [
      ['drone', 0x39424e],
      ['box', 0xc08a4e],
      ['box', 0xb57f43],
      ['box', 0xcb9558],
      ['sock', 0xd7433b],
      ['person', 0x2f6f8f],
    ],
    signs: [{ text: 'It is here!' }, { text: 'One sock' }],
    play(t, A, S) {
      const down = soft(0, 6, t),
        z = 17 * (1 - down),
        up = soft(7, 11.5, t),
        fly = t < 11.5
      put(A[0], 0, 0, z + 1.9 + up * 17, 1, 1, fly ? 1 : 0)
      A[0].h = 0.1 * Math.sin(t * 2)
      for (let i = 0; i < 3; i++) {
        const s = [1.8, 1.1, 0.6][i],
          open = 12 + i * 2.6,
          k = 1 - soft(open, open + 0.5, t),
          B = A[i + 1]
        put(B, 0, 0, z, s * (1 + 0.12 * (1 - k)), s * (1 + 0.12 * (1 - k)), k < 0.02 ? 0 : s * k)
        if (i && t < 12 + (i - 1) * 2.6) B.sz = 0
        B.h = A[0].h * (t < 6 ? 1 : 0)
      }
      go(
        A[5],
        [
          [0, 3.1],
          [7.5, 3.1],
          [9.5, 1.5],
          [21, 1.5],
          [21.6, 0.7],
          [23, 0.7],
          [27, 3.1],
        ],
        t,
        Math.PI,
      )
      size(A[5], 1)
      A[5].z += hop(6, 2, t) + hop(12, 1, t) + hop(14.6, 1, t) + hop(17.2, 2, t)
      const out = soft(17.2, 17.8, t),
        held = soft(21.8, 22.6, t)
      put(A[4], A[5].u * held - 0.35 * held, 0, 0.05 + held * (1 + A[5].z), 1, 1, out * (1 - soft(27.5, 28, t)))
      if (out * (1 - soft(27.5, 28, t)) < 0.02) size(A[4], 0)
      A[4].h = 0
      say(S[0], 1.5, 0, 2.3, span(6.2, 9, t))
      say(S[1], 1.2, 0, 2.3, span(18, 22, t))
    },
  },
  // tents, a queue, and everybody comes out with the same flat thing
  queue: {
    long: 17,
    every: 32,
    cast: [
      ...[0x3b7dd8, 0xe05a47, 0xf2b63c, 0x5b8c5a].map(c => ['person', c] as [Kind, number]),
      ...[0, 1, 2, 3].map(() => ['box', 0x1d1f22] as [Kind, number]),
      ['tent', 0xe8743b],
      ['tent', 0x3f9c8f],
      ['tent', 0xf2c14e],
    ],
    signs: [{ icon: 'smile' }, { text: 'It is flat!' }],
    play(t, A, S) {
      const D = 5
      for (let i = 0; i < 4; i++) {
        const q = (t / 8 + i) % 4,
          a = A[i],
          b = A[i + 4],
          x = q * 8
        go(
          a,
          [
            [0.3, 1.8],
            [1.4, D],
            [1.8, D, -0.5],
            [3, D, -0.5],
            [3.4, D],
            [4.6, D + 1.6],
            [5.4, D + 1.6],
            [5.6, D + 1.6, 0.8],
            [10.6, -1.8, 0.8],
            [11, -1.8],
            [16, -1.8],
            [17, -0.6],
            [24, -0.6],
            [25, 0.6],
            [30.6, 0.6],
            [31.6, 1.8],
          ],
          x,
          0,
        )
        const inn = x > 1.7 && x < 3.1 ? clamp(Math.max((2.1 - x) / 0.4, (x - 2.7) / 0.4), 0, 1) : 1
        size(a, inn)
        if (x > 5 && x < 5.5) a.z += hop(5, 1, x)
        const has = x > 2.8 && x < 10.8 ? inn * clamp((10.8 - x) * 3, 0, 1) : 0
        put(
          b,
          a.u + Math.cos(a.h) * 0.34,
          a.v + Math.sin(a.h) * 0.34,
          0.95 + a.z,
          0.05,
          0.34,
          has > 0.02 ? 0.6 * has : 0,
        )
        b.h = a.h
        if (i === 0) say(S[0], 0, 0, 0, 0)
        if (x >= 3.4 && x < 5.4) say(S[i % 2], a.u, 0, 2.1, span(3.6, 5.4, x))
      }
      for (let i = 0; i < 3; i++) {
        put(A[8 + i], -7.4 + i * 1.9, 0, 0, 0.8, 0.8, 0.8)
        A[8 + i].h = HALF
      }
    },
  },
  // a hug; somebody made of metal would like one, too
  hugs: {
    long: 11,
    every: 22,
    cast: [
      ['person', 0xe07a9a],
      ['person', 0x3f9c8f],
      ['robot', 0xf2b63c],
    ],
    signs: [{ icon: 'smile' }, { icon: 'heart' }, { icon: 'heart' }, { icon: 'heart' }],
    play(t, A, S) {
      go(
        A[0],
        [
          [0, -4.4],
          [3.6, -0.22],
          [14, -0.22],
          [19, -4.4],
        ],
        t,
        0,
      )
      go(
        A[1],
        [
          [0, 2.6],
          [3.6, 0.22],
          [14, 0.22],
          [17, 2.6],
        ],
        t,
        Math.PI,
      )
      size(A[0], 1)
      size(A[1], 1)
      A[0].z += hop(4.4, 1, t, 0.15)
      A[1].z += hop(4.4, 1, t, 0.15)
      const r = 5 - 4.1 * soft(7, 9.6, t) + 4.1 * soft(14.5, 18, t)
      put(A[2], r, 0, 0, 1, 1, 1)
      A[2].h = Math.PI
      A[2].pitch = 0.07 * span(9.6, 13.6, t, 0.7)
      say(S[0], -4.5 + 9 * (t / 22), 0, 3.5 + 0.25 * Math.sin(t * 1.4), span(0, 22, t, 1), 1.3)
      for (let i = 0; i < 3; i++) {
        const q = t - 5 - i * 2.4
        say(S[i + 1], 0.3 * Math.sin(q * 2 + i), 0, 1.9 + q * 0.5, q < 0 ? 0 : span(0, 2.6, q), 0.6)
      }
    },
  },
  // one square turns red, everybody runs
  fix: {
    long: 14,
    every: 24,
    cast: [
      ...[0, 1, 2, 3, 4, 5, 6].map(
        i => ['box', [0x216e39, 0x40c463, 0x30a14e, 0x40c463, 0x216e39, 0x9be9a8, 0x30a14e][i]] as [Kind, number],
      ),
      ...[0x3b7dd8, 0xe8a33d, 0x7a5cc4].map(c => ['person', c] as [Kind, number]),
      ...[0, 1, 2].map(() => ['bucket', 0x9aa4ad] as [Kind, number]),
    ],
    signs: [{ text: 'Who broke it?' }, { text: 'Green again!' }],
    play(t, A, S) {
      const red = soft(4, 4.3, t) * (1 - soft(9.8, 10.6, t))
      for (let i = 0; i < 7; i++) {
        const s = 0.8 * (1 + (i === 3 ? 0.3 * red + 0.06 * red * Math.sin(t * 14) : 0))
        put(A[i], (i - 3) * 1.02, 0, 0, s, s, s)
        A[i].h = 0
      }
      A[3].tint = red > 0.5 ? 0xd7263d : 0x40c463
      const W: Way[] = [
        [
          [0, -5.8],
          [5, -5.8],
          [7.2, -0.75, 0.85],
          [12, -0.75, 0.85],
          [17, -5.8],
        ],
        [
          [0, 5.8],
          [5.4, 5.8],
          [7.6, 0.75, 0.85],
          [12.4, 0.75, 0.85],
          [17.6, 5.8],
        ],
        [
          [0, 4.7],
          [5.8, 4.7],
          [6.2, 4.7, 1.0],
          [8.4, 1.9, 1.0],
          [12.8, 1.9, 1.0],
          [16.4, 4.7, 1.0],
          [17, 4.7],
        ],
      ]
      for (let i = 0; i < 3; i++) {
        const a = A[7 + i],
          b = A[10 + i]
        go(a, W[i], t, t > 6.6 && t < 13.6 ? (i ? Math.PI + 0.6 : -0.6) : HALF)
        size(a, 1)
        a.z += hop(10.8, 2, t)
        const tip = span(8.2 + i * 0.4, 10 + i * 0.4, t, 0.3)
        put(b, a.u + Math.cos(a.h) * 0.36, a.v + Math.sin(a.h) * 0.36, 0.62 + a.z + 0.4 * tip, 1, 1, 1)
        b.h = a.h
        b.pitch = 1.7 * tip
      }
      say(S[0], 0, 0, 2.3, span(4.4, 7.6, t))
      say(S[1], 0, 0, 2.4, span(10.6, 14, t))
    },
  },
  // the dog has something to tell
  dog: {
    long: 7,
    every: 20,
    cast: [
      ['dog', 0x9a6b42],
      ['person', 0x2f6f8f],
    ],
    signs: [{ icon: 'wave' }, { text: 'Good evening.' }, { text: 'Here is the news.' }, { text: 'Woof.' }],
    play(t, A, S) {
      put(A[0], 0.8, 0, hop(11.6, 2, t, 0.12, 0.3), 1, 1, 1 + 0.03 * Math.sin(t * 3))
      A[0].h = Math.PI - 0.5
      go(
        A[1],
        [
          [0, -2.8],
          [3, -0.9],
          [15, -0.9],
          [18, -2.8],
        ],
        t,
        0,
      )
      size(A[1], 1)
      A[1].z += hop(6.4, 1, t)
      say(S[0], 0.8, 0, 1.25, span(4, 11, t), 0.7)
      say(S[1], 0.8, 0, 2, span(4.3, 6.8, t))
      say(S[2], 0.8, 0, 2, span(7.2, 10.6, t))
      say(S[3], 0.8, 0, 1.6, span(11.6, 14, t))
    },
  },
}
/** One scene on its place. The place is looked for on the free strip between house and pavement, so a new map needs no new numbers; `at` and `dir` in the data go before. */
export class Story {
  readonly building: string
  readonly name: string
  readonly x: number
  readonly y: number
  /** direction of u in the world */ readonly turn: number
  readonly actors: Actor[]
  readonly signs: Sign[]
  readonly every: number
  readonly long: number
  private script: Script
  private phase: number
  private ru: number
  private rv: number
  constructor(b: BuildingDef, name: string, x: number, y: number, dx: number, dy: number, i: number) {
    const s = (this.script = SCRIPTS[name])
    this.building = b.id
    this.name = name
    this.x = x
    this.y = y
    this.ru = -dy
    this.rv = dx
    this.turn = Math.atan2(this.rv, this.ru)
    this.every = s.every
    this.long = s.long
    this.phase = ((i * 0.618034) % 1) * s.every
    this.actors = s.cast.map(([kind, tint]) => ({
      kind,
      tint: tint || WHITE,
      u: 0,
      v: 0,
      z: 0,
      h: 0,
      pitch: 0,
      sx: 1,
      sy: 1,
      sz: 1,
    }))
    this.signs = s.signs.map(puff => ({ puff, label: -1, u: 0, v: 0, z: 0, size: 0, alpha: 0 }))
  }
  at(t: number): this {
    const e = this.every,
      k = (((t + this.phase) % e) + e) % e
    this.script.play(k, this.actors, this.signs, t)
    return this
  }
  wx(u: number, v: number): number {
    return this.x + this.ru * u + this.rv * v
  }
  wy(u: number, v: number): number {
    return this.y + this.rv * u - this.ru * v
  }
  /** heading in the world */ way(h: number): number {
    return this.turn - h
  }
}
/** Middle of a free strip of this length in front of the house: [x, y, dx, dy], or null. */
export function strip(net: Net, b: BuildingDef, long: number): [number, number, number, number] | null {
  const M = net.map,
    c = centroid(b.outline),
    S = net.stops.find(s => s.building === b.id),
    L = S && net.lines[S.lane],
    k = S && L ? Math.round(S.s / L.step) : 0,
    tx = S && L ? L.x[k] : c[0],
    ty = S && L ? L.y[k] : c[1] - 60,
    W = M.defaults.walk
  let best: [number, number, number, number] | null = null,
    cost = 1e9
  const near = M.buildings
      .filter(q => Math.hypot(centroid(q.outline)[0] - c[0], centroid(q.outline)[1] - c[1]) < 90)
      .map(q => ({
        q,
        x0: Math.min(...q.outline.map(p => p[0])) - 0.7,
        x1: Math.max(...q.outline.map(p => p[0])) + 0.7,
        y0: Math.min(...q.outline.map(p => p[1])) - 0.7,
        y1: Math.max(...q.outline.map(p => p[1])) + 0.7,
      })),
    trees = M.trees.filter(q => Math.hypot(q.at[0] - c[0], q.at[1] - c[1]) < 70),
    groups = net.spots.filter(q => Math.hypot(q.at[0] - c[0], q.at[1] - c[1]) < 70),
    free = (x: number, y: number): boolean =>
      net.field.at(x, y) < -W - 0.2 &&
      !trees.some(q => (q.at[0] - x) ** 2 + (q.at[1] - y) ** 2 < 1.1) &&
      !groups.some(q => Math.hypot(q.at[0] - x, q.at[1] - y) < 1.4 + 0.12 * q.n) &&
      !near.some(
        ({ q, x0, x1, y0, y1 }) =>
          x > x0 &&
          x < x1 &&
          y > y0 &&
          y < y1 &&
          (inPoly(q.outline, x, y) || (q !== b && polyDist(q.outline, x, y) < 0.7)),
      ) &&
      !(M.water ?? []).some(q => inPoly(q, x, y))
  // every straight side that looks to the street, and for round plots a line across in front of it
  const sides: [readonly number[], readonly number[]][] = b.outline.map((p, i) => [
    p,
    b.outline[(i + 1) % b.outline.length],
  ])
  {
    const d = Math.hypot(tx - c[0], ty - c[1]) || 1,
      x = (tx - c[0]) / d,
      y = (ty - c[1]) / d,
      r = Math.max(...b.outline.map(p => (p[0] - c[0]) * x + (p[1] - c[1]) * y)),
      mx = c[0] + x * r,
      my = c[1] + y * r
    sides.push([
      [mx + y * 12, my - x * 12],
      [mx - y * 12, my + x * 12],
    ])
  }
  for (const [p, q] of sides) {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (len < 6) continue
    let dx = (q[1] - p[1]) / len,
      dy = -(q[0] - p[0]) / len
    const mx = (p[0] + q[0]) / 2,
      my = (p[1] + q[1]) / 2
    if ((mx - c[0]) * dx + (my - c[1]) * dy < 0) {
      dx = -dx
      dy = -dy
    }
    const toward = ((tx - mx) * dx + (ty - my) * dy) / Math.max(1, Math.hypot(tx - mx, ty - my))
    if (toward < 0.3) continue
    for (const v of [1.6, 1.1, 0.75, 0.6, 2.4]) {
      let run = 0
      for (let u = -len / 2 - 8; u <= len / 2 + 8; u += 0.5) {
        const x = mx - dy * u + dx * v,
          y = my + dx * u + dy * v
        let ok = true
        for (const w of [-0.35, 0.3])
          if (!free(x + dx * w, y + dy * w)) {
            ok = false
            break
          }
        run = ok ? run + 0.5 : 0
        if (run < long) continue
        const m = u - long / 2,
          e = Math.abs(m) + Math.abs(v - 1.2) * 4 + (1 - toward) * 60
        if (e < cost) {
          cost = e
          best = [mx - dy * m + dx * v, my + dx * m + dy * v, dx, dy]
        }
      }
    }
  }
  return best
}
export class Stories {
  readonly list: Story[] = []
  /** scenes for which the map has no room */ readonly left: string[] = []
  /** every different word or picture once */ readonly labels: Puff[] = []
  constructor(net: Net) {
    let i = 0
    for (const b of net.map.buildings) {
      const s = b.story
      if (!s || b.state === 'free') continue
      const c = SCRIPTS[s.name]
      if (!c) {
        this.left.push(`${b.id}: no scene "${s.name}"`)
        continue
      }
      const p = s.at
        ? ([
            s.at[0],
            s.at[1],
            Math.cos(((s.dir ?? -90) * Math.PI) / 180),
            Math.sin(((s.dir ?? -90) * Math.PI) / 180),
          ] as const)
        : strip(net, b, c.long)
      if (!p) {
        this.left.push(b.id)
        continue
      }
      this.list.push(new Story(b, s.name, p[0], p[1], p[2], p[3], i++))
    }
    const seen = new Map<string, number>()
    for (const s of this.list)
      for (const g of s.signs) {
        const k = JSON.stringify(g.puff)
        let n = seen.get(k)
        if (n === undefined) {
          n = this.labels.length
          seen.set(k, n)
          this.labels.push(g.puff)
        }
        g.label = n
      }
  }
}
