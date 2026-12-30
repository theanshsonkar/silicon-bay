import { SEAT } from './seat.ts'
/** Out of the cab and in again, in one calm move without a cut: from the seat through the window of a door, round the rear corner, to the camera behind the cab. In metres from the cab's zero point: ahead, to the side, up; direction and slope in degrees (the slope of the first marks: as from the seat). Cubic B-spline over evenly spaced marks, like the way in after the opening (board.ts): the curve stays between its marks. */
type Mark = readonly [number, number, number, number, number]
const N = NaN,
  S: Mark = [SEAT.x, 0, SEAT.z, 0, N],
  MARKS: Mark[] = [
    S,
    S,
    [0.04, 0.5, 1.08, -5, N],
    [-0.02, 1.05, 1.12, -24, -3],
    [-0.6, 1.75, 1.25, -52, -8],
    [-2.1, 2.15, 1.65, -44, -13],
    [-4.1, 1.75, 2.2, -24, -15],
    [-5.9, 0.85, 2.7, -8, -15],
    [-7.1, 0.15, 2.95, 0, -14],
    [-7.4, 0, 3, 0, -14],
  ]
/** seconds from the seat to behind the cab */ export const LONG = 2.5
/** how much of the way has the live picture behind the cab taken over */ export const over = (u: number): number => {
  const k = Math.max(0, Math.min(1, (u - 0.38) / 0.62))
  return k * k * k * (10 - 15 * k + 6 * k * k)
}
const at = (i: number, k: number): number => MARKS[Math.max(0, Math.min(MARKS.length - 1, i))][k]
/** u: share of the time, 0 seat, 1 behind the cab. side: 1 left, -1 right. pitch: slope of the look from the seat. out: ahead, side, up, direction, slope (radians) */
export function way(u: number, side: number, pitch: number, out: Float64Array): Float64Array {
  const k = Math.max(0, Math.min(1, u)),
    s =
      (k + (k * k * (3 - 2 * k) - k) * 0.25) /* the marks themselves begin and end softly */ * (MARKS.length - 1.3) +
      0.3 /* a tap is answered at once */,
    i = Math.min(MARKS.length - 1, Math.floor(s)),
    x = s - i,
    y = 1 - x,
    a = (y * y * y) / 6,
    b = (3 * x * x * x - 6 * x * x + 4) / 6,
    c = (3 * y * y * y - 6 * y * y + 4) / 6,
    d = (x * x * x) / 6
  for (let q = 0; q < 5; q++) {
    const f = (j: number): number => {
      const v = at(j, q)
      return q < 3 ? v : isNaN(v) ? pitch : (v * Math.PI) / 180
    }
    out[q] = a * f(i - 1) + b * f(i) + c * f(i + 1) + d * f(i + 2)
  }
  out[1] *= side
  out[3] *= side
  return out
}
