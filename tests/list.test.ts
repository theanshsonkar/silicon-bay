import * as T from 'three'
import { expect, test, vi } from 'vitest'
import { List, type ListBlock, type Source } from '../src/layer/list.ts'

// A list is put together over several pictures. Meanwhile a finer level of a block may be given up or come in: the list must go on with what is there now.
const N = 3000
function block(): ListBlock {
  const clusters = new Float32Array(N * 8),
    ranges = new Uint32Array(N * 36)
  for (let c = 0; c < N; c++) {
    clusters.set([c % 50, c / 50, 0, 1, 0, 9, 9, 9], c * 8)
    for (let l = 0; l < 4; l++)
      for (let h = 0; h < 3; h++) {
        const j = c * 36 + l * 9 + h * 3,
          file = l === 3 ? 0 : l === 2 ? 2 : 3
        ranges[j] = c * 9 + h * 3
        ranges[j + 1] = (file << 28) | 3
      }
  }
  return {
    id: 'a',
    clusters,
    ranges,
    whole: null,
    on: [true, false, true, true],
    x: [{ at: 0 }, null, { at: 100_000 }, { at: 200_000 }],
    runs: [null, null, null, null],
  }
}
test('a level that goes while the list is being made', () => {
  const g = new Proxy({}, { get: () => () => ({}) }) as unknown as WebGL2RenderingContext,
    b = block(),
    S: Source = {
      blocks: [b],
      store32: new Uint32Array(400_000),
      picked: Uint32Array.from({ length: N }, (_, i) => i),
      state: 1,
      hard: 0,
      views: 0,
      both: false,
      growing: false,
      T: null,
      lastBorn: -9,
      lastDone: -9,
      roadNear: [1e9, 1e9, 1e9, 1e9],
      roadHolds: () => false,
      less: { covered: false, quarter: false },
    }
  const L = new List(g, S),
    cam = new T.PerspectiveCamera(60, 1.6, 0.1, 900)
  cam.position.set(25, 30, 60)
  cam.lookAt(25, 30, 0)
  cam.updateMatrixWorld()
  L.step(cam, 800, 1)
  const all = L.front.n
  expect(all).toBe(N * 9)
  let ms = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (ms += 0.4)) // so that a list takes many pictures
  S.state++
  L.step(cam, 800, 1)
  expect(L.busy).toBe(true)
  b.on[3] = b.on[2] = false
  b.x[3] = b.x[2] = null
  S.state++
  let n = 0
  while (n++ < 200) {
    L.step(cam, 800, 1)
    if (!L.busy && L.front.state === S.state) break
  }
  clock.mockRestore()
  expect(n).toBeLessThan(200)
  expect(L.front.n).toBe(all)
})
