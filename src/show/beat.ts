/** One soft beat for picture and sound: worked out from time alone, so that both agree. */
export const BPM = 92
/** strength of the four quarters of a bar */ const HIT = [1, 0.55, 0.8, 0.55]
/** 0 to 1 for wave k (0, 1, 2 from inside to outside): swells quickly and falls slowly, every wave a little later. */
export function pulse(t: number, k = 0, bpm = BPM): number {
  const b = ((t - k * 0.09) * bpm) / 60,
    i = Math.floor(b),
    f = b - i
  return HIT[((i % 4) + 4) % 4] * (f < 0.12 ? Math.sin(((f / 0.12) * Math.PI) / 2) : Math.exp(-(f - 0.12) * 4.2))
}
/** Loudness of the beat at a distance from the building in metres: 0 from 60 m on. */
export const near = (d: number): number => {
  const q = Math.max(0, 1 - d / 60)
  return q * q
}
