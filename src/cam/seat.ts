/** The visitor's place in the cab: in the middle, looking straight ahead. All in metres from the cab's zero point (x forward, z up). The numbers come from the cab file (cam_seat, live_screen), tools/pack.ts writes them down. */
import seat from '../../city/cab/seat.json' with { type: 'json' }
export const SEAT: {
  x: number
  z: number
  up: number
  /** middle of the screen, half its width and height, its slope back */ sx: number
  sz: number
  half: number
  tall: number
  lean: number
} = seat
/** Share of the picture width the screen takes: over a quarter in a wide window, more in an upright one. */
export const share = (aspect: number): number =>
  aspect >= 16 / 9
    ? 0.285 - 0.06 * Math.min(1, (aspect - 16 / 9) / 0.56)
    : aspect >= 1
      ? 0.285 + (0.1 * (16 / 9 - aspect)) / (16 / 9 - 1)
      : Math.min(0.8, 0.385 + 0.75 * (1 - aspect))
/** How wide and how steep one looks so that the screen is complete at the lower edge, in the middle, in every shape of window.
 *  foot: share of the picture height at the bottom that belongs to buttons */
export function seatLook(aspect: number, foot: number): { fov: number; pitch: number } {
  const S = SEAT,
    d = S.sx - S.x,
    low = S.z - (S.sz - S.tall * Math.cos(S.lean)),
    near = d - S.tall * Math.sin(S.lean)
  const half = Math.atan(S.half / near / share(aspect) / aspect),
    room = 0.035 + foot,
    pitch = -Math.atan(low / near) + Math.atan((1 - 2 * room) * Math.tan(half))
  return { fov: 2 * half, pitch }
}
