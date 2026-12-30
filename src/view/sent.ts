import type * as T from 'three'
/** What of a list of numbers goes to the card in this picture: the first `n`, and only if one of them is another one than last time. At a stop most things stand still, and what stands still need not be sent sixty times a second. */
const SEEN = new WeakMap<
  object,
  {
    a: Float32Array
    /** so many of them are on the card as they stand here */ n: number
    /** the last ones have really been taken by the card */ there: boolean
  }
>()
/** true: it goes to the card */
export function sent(q: T.BufferAttribute, n: number): boolean {
  const A = q.array as Float32Array
  let s = SEEN.get(q)
  if (!s) {
    const o = (s = { a: new Float32Array(A.length), n: 0, there: true })
    q.onUpload(() => {
      o.there = true
    })
    SEEN.set(q, s)
  }
  const B = s.a
  if (s.there && n <= s.n) {
    let i = 0
    while (i < n && A[i] === B[i]) i++
    if (i === n) return false
  }
  for (let i = 0; i < n; i++) B[i] = A[i]
  s.n = s.there ? Math.max(s.n, n) : n /* the ones before never arrived: only these count */
  s.there = false
  q.clearUpdateRanges()
  q.addUpdateRange(0, n)
  q.needsUpdate = true
  return true
}
