import { expect, test } from 'vitest'
import { type View } from '../src/cam/rig.ts'
import { Wheel } from '../src/ui/hands.ts'
import { wrap } from '../src/sim/geom.ts'
import { bench, solid } from './bench.ts'
/** The hand on mouse, trackpad and glass, as the browser would tell it. The map follows the hand within a twentieth of a second; how evenly: uneven.test.ts. So "exactly under the pointer" is measured a quarter of a second after the hand rests, and while it moves the picture may be that far behind. */
const off = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1])
test('whole city, mouse: the ground stays exactly under the pointer while sliding, runs out softly and never comes back', () => {
  const { r, run, send, at } = bench()
  r.whole()
  run(4)
  r.zoom(0.4, 0, 0)
  run(1)
  const g = r.ground(...at(900, 500))
  let worst = 0
  send('pointerdown', { clientX: 900, clientY: 500 })
  run(0.5, i => {
    const x = 900 - i * 9,
      y = 500 + i * 4
    send('pointermove', { clientX: x, clientY: y })
    worst = Math.max(worst, off(r.ground(...at(x, y)), g))
  })
  const lag = (((((60 * Math.hypot(9, 4)) / 998) * r.bird.tall) / Math.sin(0.54)) * 2) / r.grip
  expect(worst).toBeLessThan(lag * 1.2)
  run(0.3)
  expect(off(r.ground(...at(900 - 29 * 9, 500 + 29 * 4)), g)).toBeLessThan(0.01)
  run(0.2, i => send('pointermove', { clientX: 639 - i * 9, clientY: 616 + i * 4 }))
  send('pointerup', { clientX: 639, clientY: 616 })
  let x = r.bird.x,
    v = 1e9,
    gone = 0
  run(1.6, () => {
    const d = r.bird.x - x
    x = r.bird.x
    if (gone++ > 1) {
      expect(d).toBeGreaterThanOrEqual(-1e-9)
      expect(d).toBeLessThanOrEqual(v + 1e-4)
      v = d
    }
  })
  const x1 = r.bird.x
  run(1)
  expect(Math.abs(r.bird.x - x1)).toBeLessThan(1e-6)
  expect(off(r.ground(...at(900, 500)), g)).toBeGreaterThan(5)
})
test('whole city, trackpad: two fingers slide it (Chrome and Safari), point for point, without zooming', () => {
  for (const factor of [3, 0]) {
    const { r, run, send, at } = bench()
    r.whole()
    run(4)
    r.zoom(0.35, 0, 0)
    run(1)
    const tall = r.bird.tall,
      g = r.ground(...at(840, 499))
    let sx = 0,
      sy = 0
    run(1, i => {
      const dx = Math.round(14 * Math.sin(i / 19) * 4) / 4,
        dy = -Math.round(9 * Math.sin(i / 19))
      sx += dx
      sy += dy
      send('wheel', { deltaX: dx, deltaY: dy, ...(factor ? { wheelDeltaY: -dy * factor } : {}) })
    })
    run(0.3)
    expect(Math.abs(sx)).toBeGreaterThan(300)
    expect(r.bird.tall).toBeCloseTo(tall, 6)
    expect(off(r.ground(...at(840 - sx, 499 - sy)), g)).toBeLessThan(0.01)
  }
  // straight up and down only, from slow to fast: still a slide
  const { r, run, send } = bench()
  r.whole()
  run(4)
  r.zoom(0.35, 0, 0)
  run(1)
  const tall = r.bird.tall,
    y = r.bird.y
  run(0.6, i => {
    const dy = [1, 2, 4, 9, 17, 30, 52, 60, 44, 30][Math.min(9, i >> 1)]
    send('wheel', { deltaY: dy, wheelDeltaY: -3 * dy })
  })
  expect(r.bird.tall).toBeCloseTo(tall, 6)
  expect(r.bird.y).toBeLessThan(y - 5)
})
test('whole city, pinch: zooms to the pointer, strongly, and what is under the pointer stays there in every picture', () => {
  const { r, run, send, at } = bench()
  r.whole()
  run(4)
  const P = at(1080, 420),
    t0 = r.bird.tall
  expect(t0).toBeGreaterThan(300)
  const g = r.ground(...P)
  let worst = 0,
    was = t0
  run(1, i => {
    send('wheel', { clientX: 1080, clientY: 420, deltaY: -[1, 2, 4, 6, 6, 5, 4, 3, 2, 1][(i / 6) | 0], ctrlKey: true })
    worst = Math.max(worst, off(r.ground(...P), g))
    expect(r.bird.tall).toBeLessThanOrEqual(was + 1e-9)
    was = r.bird.tall
  })
  run(0.6, () => {
    worst = Math.max(worst, off(r.ground(...P), g))
  })
  expect(worst).toBeLessThan(0.02)
  console.log(`one pinch of a second: from ${t0.toFixed(0)} m to ${r.bird.tall.toFixed(0)} m high`)
  expect(r.bird.tall).toBeLessThan(t0 / 7)
  // Safari's own events
  const s = bench()
  s.r.whole()
  s.run(4)
  const h = s.r.ground(...P),
    a = s.r.bird.tall
  s.send('gesturestart', { scale: 1, clientX: 1080, clientY: 420 }, true)
  s.run(0.5, i => s.send('gesturechange', { scale: 1 + i / 15, clientX: 1080, clientY: 420 }, true))
  s.send('gestureend', { scale: 3 }, true)
  s.run(0.6)
  expect(s.r.bird.tall).toBeLessThan(a / 3)
  expect(off(s.r.ground(...P), h)).toBeLessThan(0.02)
})
test('whole city, mouse wheel: about three notches from the whole city to a quarter, down to a single building, back without a jump', () => {
  const { r, run, send, at } = bench()
  r.whole()
  run(4)
  const t0 = r.bird.tall,
    P = at(700, 560),
    g = r.ground(...P),
    notch = (n: number, dy: number): void => {
      for (let i = 0; i < n; i++) {
        send('wheel', { clientX: 700, clientY: 560, deltaY: dy, wheelDeltaY: -Math.sign(dy) * 120 })
        run(0.12)
      }
    }
  notch(3, -100)
  run(0.5)
  expect(r.bird.tall).toBeLessThan(t0 / 3.5)
  expect(off(r.ground(...P), g)).toBeLessThan(0.02)
  notch(5, -100)
  run(0.6)
  expect(r.bird.tall).toBeLessThan(24)
  expect(off(r.ground(...P), g)).toBeLessThan(0.02)
  let x = r.bird.x,
    y = r.bird.y,
    v = 0,
    jerk = 0
  const see = (): void => {
    const d = Math.hypot(r.bird.x - x, r.bird.y - y) / r.bird.tall
    jerk = Math.max(jerk, d - v)
    v = d
    x = r.bird.x
    y = r.bird.y
  }
  for (let i = 0; i < 10; i++) {
    send('wheel', { clientX: 60, clientY: 40, deltaY: 100, wheelDeltaY: -120 })
    run(0.12, see)
  }
  run(1, see)
  expect(r.bird.tall).toBeCloseTo(r.widest(), 0)
  expect(jerk).toBeLessThan(0.14)
  const a = [r.bird.x, r.bird.y]
  run(1)
  expect(Math.hypot(r.bird.x - a[0], r.bird.y - a[1])).toBeLessThan(1e-6)
})
test('a slow wheel of a Mac mouse, a wheel in lines, a slide and a pinch are told apart', () => {
  const read = (l: Partial<WheelEvent>[]): boolean[] => {
    const q = new Wheel()
    return l.map(
      (e, i) =>
        q.read({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, timeStamp: 1000 + i * 16, ...e } as WheelEvent & {
          wheelDeltaY: number
        }).zoom,
    )
  }
  expect(read([{ deltaY: 4.000244140625 }, { deltaY: 8.00048828125 }])).toEqual([true, true])
  expect(read([{ deltaY: 3, deltaMode: 1 }])).toEqual([true])
  expect(read([{ deltaY: 100 }, { deltaY: 100 }])).toEqual([true, true])
  expect(read([{ deltaY: 1 }, { deltaY: 60 }, { deltaY: 2, deltaX: 1 }])).toEqual([false, false, false])
  expect(read([{ deltaY: -2, ctrlKey: true }])).toEqual([true])
})
test('whole city: the hand also counts during the flight and right after it, without a jump', () => {
  for (const wait of [0.1, 0.5, 1, 1.6, 2.2]) {
    const { r, run, send } = bench()
    r.choose('behind')
    run(2)
    r.whole()
    run(wait)
    const plain = bench()
    plain.r.choose('behind')
    plain.run(2)
    plain.r.whole()
    plain.run(wait)
    let far = 0,
      lx = r.lx,
      ly = r.ly,
      v = 0,
      tall = 0
    const see = (): void => {
      const d = Math.hypot(r.lx - lx, r.ly - ly)
      if (tall) far = Math.max(far, Math.abs(d - v))
      v = d
      lx = r.lx
      ly = r.ly
      tall = r.tall
    }
    send('pointerdown', { clientX: 800, clientY: 500 })
    run(0.4, i => {
      see()
      send('pointermove', { clientX: 800 + i * 10, clientY: 500 })
    })
    send('pointerup', { clientX: 1040, clientY: 500 })
    run(3, see)
    r.zoom(0.5, 0, 0)
    run(1)
    expect(r.showing).toBe('bird')
    expect(r.flying).toBe(false)
    expect(r.bird.follow).toBe(false)
    expect(far).toBeLessThan(12)
  }
})
test('every view near the ground: dragging looks round, it stays while held, comes back gently some seconds later, zoom stays; never inside anything, no jump', () => {
  for (const v of ['seat', 'behind', 'wheel', 'drone', 'street'] as View[])
    for (const dir of [1, -1]) {
      const { r, w, run, send } = bench()
      r.choose(v)
      r.visits = false
      /* the camera at the stops has its own test (stops.test.ts) */ run(6)
      const yaw = (): number => Math.atan2(r.ly - r.ey, r.lx - r.ex),
        rel = (): number => wrap(yaw() - w.cab.h)
      let last = yaw(),
        most = 0,
        inside = '',
        cuts = r.cuts
      const see = (): void => {
        const y = yaw()
        if (cuts === r.cuts) most = Math.max(most, Math.abs(wrap(y - last)))
        cuts = r.cuts
        last = y
        const s = solid.at(r.ex, r.ey, r.ez, 0)
        if (s && !inside) inside = `${v} ${s} at ${r.cab()}`
      }
      const a = rel(),
        a0 = yaw()
      send('pointerdown', { clientX: 800, clientY: 500 })
      run(0.5, i => {
        send('pointermove', { clientX: 800 + dir * i * 14, clientY: 500 + i * 2 })
        see()
      })
      const turned = Math.abs(v === 'street' ? wrap(yaw() - a0) : wrap(rel() - a))
      if (v !== 'street') expect(turned).toBeGreaterThan(0.45)
      run(8, see)
      if (v === 'behind' || v === 'drone' || v === 'wheel') expect(Math.abs(rel())).toBeGreaterThan(0.3)
      send('pointerup', { clientX: 1200, clientY: 500 })
      run(2.5, see)
      if (v === 'behind') {
        expect(Math.abs(wrap(rel() - a))).toBeGreaterThan(0.3)
        run(8, see)
        expect(Math.abs(rel())).toBeLessThan(0.5)
      }
      expect(inside).toBe('')
      expect(most * 60 * 57.3).toBeLessThan(330)
      if (v === 'behind') {
        const d0 = Math.hypot(r.ex - w.cab.x, r.ey - w.cab.y)
        for (let i = 0; i < 30; i++) {
          send('wheel', { deltaY: 3, ctrlKey: true })
          run(1 / 60)
        }
        run(2)
        expect(Math.hypot(r.ex - w.cab.x, r.ey - w.cab.y)).toBeGreaterThan(d0 * 1.4)
        run(6)
        expect(Math.hypot(r.ex - w.cab.x, r.ey - w.cab.y)).toBeGreaterThan(d0 * 1.3)
      }
    }
}, 30000)
test('a whole minute of restless looking round while the cab drives: the camera is never inside a house, a tree or the ground', () => {
  for (const v of ['behind', 'wheel', 'drone'] as View[]) {
    const { r, run, send } = bench()
    r.choose(v)
    run(2)
    const bad = new Set<string>()
    send('pointerdown', { clientX: 800, clientY: 500 })
    run(90, i => {
      send('pointermove', { clientX: 800 + 500 * Math.sin(i / 90), clientY: 500 + 260 * Math.sin(i / 57) })
      if (i % 400 === 0) send('wheel', { deltaY: i % 800 ? -30 : 30, ctrlKey: true })
      const s = solid.at(r.ex, r.ey, r.ez, 0)
      if (s) bad.add(`${s} ${r.cab()}`)
    })
    expect([...bad].slice(0, 4)).toEqual([])
  }
}, 30000)
