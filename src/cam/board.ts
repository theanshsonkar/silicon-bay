import { SEAT } from './seat.ts'
/** The way into the cab after the opening: down behind it, along the kerb round to its front, and through the open door onto the seat. One curve without a corner: position, direction and angle of view are smooth up to their second derivative, and nothing stands still on the way.
 *  All in metres from the cab's zero point: ahead, to its left, up. Cubic B-splines over evenly spaced marks: the curve stays within its marks, so what is free there is free on the whole way. */
/** seconds of the opening: the doors begin to open and to shut, the cab pulls out; behind the cab at 13.6, on the seat at LAND (19.6) */
export const OPEN = 16.2,
  SHUT = 18.9,
  AWAY = 20.3
/** until here the look from above goes over into this way */ export const JOINED = 13.6
const STEP = 0.5,
  FROM = 11.1
/** eye, height of what it looks at, direction in degrees (0 ahead, 90 to the left; NaN: to the cab), share of the lens of the seat */
type Mark = readonly [number, number, number, number, number, number]
const N = NaN,
  MARKS: Mark[] = [
    /* from the middle of the road: somebody stands on the pavement ten metres behind */ [-20.5, 6, 10.5, 0.7, N, 0],
    [-17, 5.4, 7.2, 0.7, N, 0],
    [-13.6, 4.5, 4.6, 0.7, N, 0],
    [-10.8, 3.4, 2.6, 0.7, N, 0],
    [-8.7, 1.9, 1.45, 0.7, N, 0],
    /* 13.6 */ [-7.3, -0.1, 1, 0.7, N, 0],
    [-5.9, -2.4, 0.82, 0.7, N, 0],
    [-4.1, -4, 0.75, 0.7, N, 0],
    [-1.7, -4.85, 0.72, 0.7, N, 0],
    /* 15.6 */ [0.9, -5, 0.74, 0.72, N, 0],
    [2.9, -4.75, 0.8, 0.76, N, 0],
    [4.15, -3.95, 0.9, 0.82, N, 0],
    [3.7, -3, 1, 0.9, 136, 0.04],
    [1.9, -2.8, 1.06, 0.98, 124, 0.2],
    [0.05, -2.95, 1.1, 1.02, 92, 0.5],
    [-0.45, -1.5, 1.1, 1.04, 48, 0.8],
    /* 19.1 */ [SEAT.x, 0, SEAT.z, SEAT.z, 0, 1],
  ]
const COUNT = MARKS.length + 3,
  at = (i: number): Mark => MARKS[Math.max(0, Math.min(MARKS.length - 1, i))]
/** Uniform cubic B-spline: value of channel k after t seconds of the opening */
function curve(t: number, f: (i: number) => number): number {
  const u = Math.max(0, Math.min(COUNT, (t - FROM) / STEP)),
    i = Math.floor(u),
    x = u - i,
    y = 1 - x
  return (
    (y * y * y * f(i - 1) +
      (3 * x * x * x - 6 * x * x + 4) * f(i) +
      (3 * y * y * y - 6 * y * y + 4) * f(i + 1) +
      x * x * x * f(i + 2)) /
    6
  )
}
/** 0 to 1 without a corner in speed or in push */ export const ease = (u: number): number =>
  u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 - 15 * u + 6 * u * u)
export interface Boarding {
  f: number
  l: number
  z: number
  /** direction from ahead, slope up */ yaw: number
  pitch: number
  fov: number
}
/** half the cab: length, width, height */ const BODY = [2.15, 0.98, 1.5]
/** An upright picture stands farther off to the side, only outside. */ const far = (aspect: number): number =>
  0.27 * Math.max(0, Math.min(1, (1 - aspect) / 0.5))
function place(t: number, aspect: number, o: Boarding): void {
  o.f = curve(t, i => at(i)[0])
  o.l = curve(t, i => at(i)[1]) * (1 + far(aspect) * (1 - ease((t - 15.8) / 2)))
  o.z = curve(t, i => at(i)[2])
}
function look(t: number, aspect: number, seat: number, turn: number[], o: Boarding): void {
  const w = curve(t, i => at(i)[5]),
    h = curve(t, i => at(i)[3])
  o.yaw = curve(t, i => turn[within(i)])
  o.pitch =
    Math.atan2(h - o.z, Math.max(1.5, Math.hypot(o.f, o.l))) * (1 - w) +
    0.9 *
      far(aspect) *
      ease((t - 13) / 2.2) /* upright: the cab in the lower part, the city above it, not the bare pavement below */ *
      (1 - w) +
    seat * w
  o.fov = w
}
const within = (i: number): number => Math.max(0, Math.min(MARKS.length - 1, i))
/** For each shape of picture, at each mark: direction to the middle of the cab as it is seen from there, and the angle of view while outside as logarithm: about 40 mm, wider where the whole cab would not fit in. */
interface Lens {
  turn: number[]
  wide: number[]
}
const lenses = new Map<number, Lens>()
function lens(aspect: number): Lens {
  const key = Math.round(aspect * 50),
    had = lenses.get(key)
  if (had) return had
  const o: Boarding = { f: 0, l: 0, z: 0, yaw: 0, pitch: 0, fov: 0 }
  const turn = MARKS.map((m, i) => {
    if (!isNaN(m[4])) return (m[4] * Math.PI) / 180
    place(FROM + i * STEP, aspect, o)
    const mid = Math.atan2(-o.l, -o.f)
    let a = 9,
      b = -9
    for (let k = 0; k < 4; k++) {
      const d = Math.atan2((k & 2 ? 1 : -1) * BODY[1] - o.l, (k & 1 ? 1 : -1) * BODY[0] - o.f) - mid,
        q = Math.atan2(Math.sin(d), Math.cos(d))
      a = Math.min(a, q)
      b = Math.max(b, q)
    }
    return mid + (a + b) / 2
  })
  const wide = MARKS.map((_, i) => {
    let need = Math.tan(0.25)
    for (let t = FROM + (i - 1) * STEP; t < Math.min(17, FROM + (i + 1) * STEP); t += 0.1) {
      place(t, aspect, o)
      look(t, aspect, 0, turn, o)
      const c = Math.cos(o.yaw),
        s = Math.sin(o.yaw),
        p = Math.cos(o.pitch),
        q = Math.sin(o.pitch)
      for (let k = 0; k < 8; k++) {
        const x = (k & 1 ? 1 : -1) * BODY[0] - o.f,
          y = (k & 2 ? 1 : -1) * BODY[1] - o.l,
          z = (k & 4 ? BODY[2] : 0.1) - o.z,
          a = x * c + y * s,
          side = y * c - x * s,
          deep = a * p + z * q,
          up = z * p - a * q
        if (deep > 0.3) need = Math.max(need, (Math.abs(side) / deep / aspect) * 1.04, (Math.abs(up) / deep) * 1.04)
      }
    }
    return Math.log(2 * Math.atan(need))
  })
  const last = Math.floor((17 - FROM) / STEP)
  for (let i = last + 1; i < wide.length; i++) wide[i] = wide[last]
  if (lenses.size > 30) lenses.clear()
  const q = { turn, wide }
  lenses.set(key, q)
  return q
}
/** The picture after t seconds of the opening. seat: angle of view and slope of the look from the seat */
export function boarding(t: number, aspect: number, seat: { fov: number; pitch: number }, o: Boarding): Boarding {
  const L = lens(aspect)
  place(t, aspect, o)
  look(t, aspect, seat.pitch, L.turn, o)
  const a = curve(t, i => L.wide[within(i)])
  o.fov = Math.exp(a + (Math.log(seat.fov) - a) * o.fov)
  return o
}
