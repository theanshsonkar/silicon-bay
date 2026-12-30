/** The hand on mouse, trackpad and glass, as the browser would tell it. */
import { readMap } from '../tools/city-files.ts'
import { Net } from '../src/sim/net.ts'
import { World } from '../src/sim/world.ts'
import { Rig } from '../src/cam/rig.ts'
import { Solid } from '../src/cam/solid.ts'
import { hands } from '../src/ui/hands.ts'
import { pick } from '../src/cam/pick.ts'
export const city = readMap('city'),
  net = new Net(city),
  solid = new Solid(city),
  W = 1680,
  H = 998,
  G = globalThis as Record<string, any>
type L = Map<string, ((e: any) => void)[]>
export const bench = (): {
  r: Rig
  w: World
  send: (n: string, e?: object, doc?: boolean) => void
  run: (s: number, each?: (i: number) => void) => void
  at: (x: number, y: number) => [number, number]
  clock: { t: number }
  clicks: string[]
} => {
  const own: L = new Map(),
    all: L = new Map(),
    put =
      (l: L) =>
      (n: string, f: (e: any) => void): void => {
        l.set(n, [...(l.get(n) ?? []), f])
      },
    clock = { t: 1000 },
    clicks: string[] = []
  Object.assign(G, {
    innerWidth: W,
    innerHeight: H,
    addEventListener: put(all),
    document: { addEventListener: put(all) },
  })
  const w = new World(city, { seed: 1, net }),
    r = new Rig(w, solid)
  r.aspect = W / H
  const tick = hands({ addEventListener: put(own), setPointerCapture() {} } as unknown as HTMLCanvasElement, w, r, {
    click: (x, y) => {
      clicks.push(pick(r, x, y)?.building ?? '')
      return true
    },
    view: v => (v === 'film' ? r.setFilm(!r.film) : r.choose(v)),
    whole: () => r.whole(),
    skip() {},
    back: () => r.back(),
    next() {},
    look() {},
    close() {},
    took() {},
    meter() {},
    tilt() {},
  })
  let k = 0
  return {
    r,
    w,
    clock,
    clicks,
    at: (x, y) => [(x - W / 2) / H, 0.5 - y / H],
    send: (n, e = {}, doc = false) => {
      for (const f of (doc ? all : own).get(n) ?? [])
        f({
          type: n,
          pointerId: 1,
          timeStamp: clock.t,
          clientX: W / 2,
          clientY: H / 2,
          deltaX: 0,
          deltaY: 0,
          deltaMode: 0,
          ctrlKey: false,
          preventDefault() {},
          ...e,
        })
    },
    run: (s, each) => {
      for (let i = 0; i < Math.round(s * 60); i++) {
        clock.t += 1000 / 60
        each?.(i)
        tick()
        if (k++ % 2 === 0) w.step()
        w.blend = k % 2 ? 0.5 : 0.999
        r.update(1 / 60)
      }
    },
  }
}
/** the same chance every time */ export const mulberry = (a: number) => (): number => {
  a = (a + 0x6d2b79f5) | 0
  let t = Math.imul(a ^ (a >>> 15), 1 | a)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
