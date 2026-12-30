interface Key {
  t: number
  eye: ArrayLike<number>
  look: ArrayLike<number>
  fov?: number
}
/** A smooth way through all moments: softly off, softly to a stop, no corner in between. Writes eye and look, gives back which key was passed last. */
export function along3(
  K: readonly Key[],
  t: number,
  eye: { [i: number]: number },
  look: { [i: number]: number },
): number {
  let k = 0
  while (k < K.length - 2 && t > K[k + 1].t) k++
  const a = K[k],
    b = K[Math.min(k + 1, K.length - 1)],
    h = Math.max(1e-6, b.t - a.t),
    u = Math.min(1, Math.max(0, (t - a.t) / h)),
    w = 1 - u,
    A = (1 + 2 * u) * w * w,
    B = u * u * (3 - 2 * u),
    C = h * u * w * w,
    D = -h * u * u * w,
    p = K[k - 1],
    q = K[k + 2]
  for (let i = 0; i < 3; i++) {
    const m = K.length === 2 ? 0.7 / h : 0,
      s0 = p ? (b.eye[i] - p.eye[i]) / (b.t - p.t) : m * (b.eye[i] - a.eye[i]),
      s1 = q ? (q.eye[i] - a.eye[i]) / (q.t - a.t) : m * (b.eye[i] - a.eye[i]),
      l0 = p ? (b.look[i] - p.look[i]) / (b.t - p.t) : m * (b.look[i] - a.look[i]),
      l1 = q ? (q.look[i] - a.look[i]) / (q.t - a.t) : m * (b.look[i] - a.look[i])
    eye[i] = a.eye[i] * A + b.eye[i] * B + s0 * C + s1 * D
    look[i] = a.look[i] * A + b.look[i] * B + l0 * C + l1 * D
  }
  return k
}
export function fov3(K: readonly Key[], k: number, t: number, usual: number): number {
  const a = K[k],
    b = K[Math.min(k + 1, K.length - 1)],
    u = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t))),
    s = u * u * (3 - 2 * u)
  return (a.fov ?? usual) * (1 - s) + (b.fov ?? usual) * s
}
