import { expect, test } from 'vitest'
import { bench, mulberry } from './bench.ts'
/** A real hand is even, but the browser tells of it unevenly: 60 or 120 times a second, in whole points, late, in bunches, with gaps. speed: points a second at a time in seconds; the hand's own way is its sum. */
const speed = (t: number): number =>
  t < 0.1
    ? 0
    : t < 1.1
      ? 700 * Math.sin((t - 0.1) * Math.PI) ** 2
      : t < 1.5
        ? 0
        : t < 3
          ? -900 * Math.sin(((t - 1.5) / 1.5) * Math.PI)
          : t < 3.4
            ? 250
            : t < 4.4
              ? 1100 * Math.sin((t - 3.4) * Math.PI)
              : 0
/** what the picture does, compared with the hand: shake = how much its step changes from picture to picture beyond what the hand itself does, in points; behind = seconds */
function drag(
  rate: number,
  grip: number,
  zooms: boolean,
): { shake: number; behind: number; end: number; stand: number } {
  const { r, run, send, clock } = bench(),
    rnd = mulberry(5)
  r.whole()
  run(4)
  r.zoom(0.35, 0, 0)
  run(1)
  r.grip = grip
  const t0 = clock.t,
    x0 = r.bird.x,
    H = 998,
    way: number[] = [0]
  for (let i = 1; i <= 6000; i++) way.push(way[i - 1] + speed(i / 1000) / 1000)
  const events: { at: number; t: number; x: number }[] = []
  for (let t = 0; t < 4600; t += 1000 / rate) {
    const w = Math.round(way[Math.floor(t)])
    const wait = rnd() < 0.06 ? 28 + rnd() * 18 : rnd() * 9
    events.push({ at: Math.max(t + wait, events.length ? events[events.length - 1].at : 0), t, x: 840 - w })
  }
  send('pointerdown', { clientX: 840 })
  const pos: number[] = []
  let e = 0,
    tall = r.bird.tall
  run(4.6, i => {
    for (; e < events.length && events[e].at <= clock.t - t0; e++)
      send('pointermove', { clientX: events[e].x, timeStamp: t0 + events[e].t })
    if (zooms && i % 90 === 45)
      send('wheel', { clientX: 840, clientY: 499, deltaY: i % 180 < 90 ? -2 : 2, ctrlKey: true })
    pos.push(((r.bird.x - x0) / tall) * H)
  })
  send('pointerup', { clientX: 840 })
  run(1)
  // the best delay: where the picture's way lies on the hand's way
  let behind = 0,
    best = 1e9
  for (let d = 0; d < 160; d += 2) {
    let q = 0
    pos.forEach((p, i) => {
      q += (p - way[Math.max(0, Math.round(((i + 1) * 1000) / 60 - d))]) ** 2
    })
    if (q < best) {
      best = q
      behind = d
    }
  }
  let sum = 0
  const own = (i: number): number => way[Math.max(0, Math.round(((i + 1) * 1000) / 60 - behind))]
  for (let i = 2; i < pos.length; i++)
    sum += (pos[i] - 2 * pos[i - 1] + pos[i - 2] - own(i) + 2 * own(i - 1) - own(i - 2)) ** 2
  return {
    shake: Math.sqrt(sum / (pos.length - 2)),
    behind: behind / 1000,
    end: Math.abs(((r.bird.x - x0) / r.bird.tall) * H - way[4600]),
    stand: Math.sqrt(best / pos.length),
  }
}
test('an uneven hand, 60 and 120 events a second: the picture moves evenly, close behind the hand', () => {
  for (const rate of [60, 120]) {
    const was = drag(rate, 1e6, false),
      is = drag(rate, 44, false)
    console.log(
      `${rate} events a second: step from picture to picture shakes by ${was.shake.toFixed(2)} points when it follows the events, ${is.shake.toFixed(2)} as it is now; ${(was.behind * 1000).toFixed(0)} and ${(is.behind * 1000).toFixed(0)} ms behind the hand; off its way ${was.stand.toFixed(1)} and ${is.stand.toFixed(1)}`,
    )
    expect(is.shake).toBeLessThan(was.shake / 5)
    expect(is.shake).toBeLessThan(1.3)
    expect(is.behind - was.behind).toBeLessThan(0.05)
    expect(Math.abs(is.end - was.end)).toBeLessThan(0.05)
    expect(is.end).toBeLessThan(2.5)
  }
})
test('zooming and dragging in turns with an uneven hand: no picture jumps', () => {
  for (const rate of [60, 120]) {
    const { r, run, send, clock } = bench(),
      rnd = mulberry(9)
    r.whole()
    run(4)
    r.zoom(0.35, 0, 0)
    run(1)
    let x = r.bird.x,
      t = r.bird.tall,
      v = 0,
      z = 0,
      push = 0,
      pull = 0,
      at = 840
    send('pointerdown', { clientX: at })
    run(6, i => {
      const dx = ((r.bird.x - x) / r.bird.tall) * 998,
        dz = Math.log(r.bird.tall / t)
      if (i > 2) {
        push = Math.max(push, Math.abs(dx - v))
        pull = Math.max(pull, Math.abs(dz - z))
      }
      v = dx
      z = dz
      x = r.bird.x
      t = r.bird.tall
      const n = rnd() < 0.15 ? 0 : rnd() < 0.2 ? 2 : 1,
        go = Math.sin(i / 20) * 10
      if (i % 80 < 50)
        for (let k = 0; k < (n * rate) / 60; k++) {
          at += (go * 60) / rate
          send('pointermove', { clientX: Math.round(at), timeStamp: clock.t + k })
        }
      else
        for (let k = 0; k < n; k++)
          send('wheel', { clientX: 840, clientY: 499, deltaY: (i % 160 < 80 ? -1 : 1) * 6 * rnd(), ctrlKey: true })
    })
    console.log(
      `${rate}: largest change of the step ${push.toFixed(2)} points, of the zoom ${(100 * pull).toFixed(2)} %`,
    )
    expect(push).toBeLessThan(4.5)
    expect(pull).toBeLessThan(0.02)
  }
})
test('letting go in full swing: the picture glides on without a push or a stop', () => {
  for (const rate of [60, 120]) {
    const { r, run, send, clock } = bench()
    r.whole()
    run(4)
    r.zoom(0.35, 0, 0)
    run(1)
    send('pointerdown', { clientX: 1200 })
    const v: number[] = []
    let x = r.bird.x
    const see = (): void => {
      v.push(((r.bird.x - x) / r.bird.tall) * 998)
      x = r.bird.x
    }
    run(0.4, i => {
      see()
      for (let k = 0; k < rate / 60; k++)
        send('pointermove', { clientX: 1200 - (i + ((k + 1) * 60) / rate) * 12, timeStamp: clock.t + k * 8 })
    })
    send('pointerup', { clientX: 912, timeStamp: clock.t + 8 })
    const at = v.length
    run(1.5, see)
    const m = v.slice(at - 4)
    let jump = 0
    for (let i = 1; i < m.length; i++) jump = Math.max(jump, Math.abs(m[i] - m[i - 1]))
    console.log(
      `let go at ${v[at - 1].toFixed(1)} points a picture; largest change of the step after that ${jump.toFixed(2)}, most ${Math.max(...m).toFixed(1)}`,
    )
    expect(jump).toBeLessThan(1.6)
    expect(Math.max(...m)).toBeLessThan(13.5)
    expect(v[v.length - 1]).toBeLessThan(0.3)
  }
})
