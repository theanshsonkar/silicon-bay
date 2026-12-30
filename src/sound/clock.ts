/** The clock of the page: the same beat for the picture (show/beat.ts) and for the sound. */
export const BPM = 92,
  /** beats of the loop at the disc */ BEATS = 16,
  BEAT = 60 / BPM
/** Beats since second 0 of the page time: whole numbers are the strokes. A function of time alone: picture and sound ask the same clock. */
export const clock = (t: number, bpm = BPM): number => (t * bpm) / 60
const HIT = [1, 0.55, 0.8, 0.55]
/** 0 to 1 for wave k of the disc; the same curve as show/beat.ts */
export function pulse(t: number, k = 0, bpm = BPM): number {
  const b = clock(t - k * 0.09, bpm),
    i = Math.floor(b),
    f = b - i
  return HIT[((i % 4) + 4) % 4] * (f < 0.12 ? Math.sin(((f / 0.12) * Math.PI) / 2) : Math.exp(-(f - 0.12) * 4.2))
}
export function rand(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
