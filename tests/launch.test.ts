import { expect, test } from 'vitest'
import {
  ARM_LONG,
  ARM_Y,
  ARM_Z,
  armR,
  BACK,
  board,
  BOOSTER_H,
  CATCH,
  Clouds,
  confetti,
  DOWN,
  figure,
  GONE,
  HIDE,
  Launch,
  launchAt,
  COUNT,
  LENGTH,
  LIFT,
  newPose,
  OPEN,
  PAD,
  PIN,
  RADIUS,
  SET,
  SHOW,
  TOWER,
} from '../src/show/launch.ts'
import { TITLE_TO } from '../src/show/growth.ts'
type V = [number, number, number]
const axis = (p: Float64Array): V => {
  const c = Math.cos(p[4])
  return [-Math.sin(p[4]), -Math.sin(p[3]) * c, Math.cos(p[3]) * c]
}
const along = (p: Float64Array, s: number): V => {
  const a = axis(p)
  return [p[0] + a[0] * s, p[1] + a[1] * s, p[2] + a[2] * s]
}
const N = LENGTH * 240,
  o = newPose()
test('the booster hangs in the arms to within 5 cm, from the catch until it is set down', () => {
  let worst = 0
  for (let t = CATCH; t <= SET; t += 0.01) {
    launchAt(t, o)
    const p = along(o.booster, PIN),
      rail = ARM_Z + o.lift + armR(PAD[0] - TOWER[0]) + 0.24 + 0.02
    worst = Math.max(worst, Math.hypot(p[0] - PAD[0], p[1] - PAD[1], p[2] - rail))
    expect(o.open).toBeLessThan(0.01)
  }
  console.log(`catch: farthest from the rails ${(worst * 100).toFixed(2)} cm`)
  expect(worst).toBeLessThan(0.05)
  launchAt(DOWN + 0.5, o)
  expect(Math.hypot(o.booster[0] - PAD[0], o.booster[1] - PAD[1], o.booster[2] - PAD[2])).toBeLessThan(0.01)
})
test('no jump in place or speed, of nothing', () => {
  const read = (t: number): number[] => {
    launchAt(t, o)
    return [...along(o.booster, 0), ...along(o.booster, 31), o.lift, o.open * 0.5, o.bridge * 0.2]
  }
  let a = read(0),
    b = read(1 / 240),
    dv = 0,
    at = 0
  for (let i = 2; i < N; i++) {
    const c = read(i / 240)
    if (Math.abs(i / 240 - BACK) > 0.02)
      for (let k = 0; k < c.length; k++) {
        const v = Math.abs(c[k] - 2 * b[k] + a[k]) * 240
        if (v > dv) {
          dv = v
          at = i / 240
        }
      }
    a = b
    b = c
  }
  console.log(`largest change of speed in 1/240 s: ${dv.toFixed(2)} m/s at ${at.toFixed(2)} s`)
  expect(dv).toBeLessThan(0.5)
})
test('never through tower, ring, arms or table', () => {
  let tower = 99,
    arm = 99,
    table = 99,
    armAt = 0
  for (let i = 0; i <= LENGTH * 60; i++) {
    const t = i / 60
    launchAt(t, o)
    const bodies: [Float64Array, number, boolean][] = [[o.booster, BOOSTER_H, true]]
    for (const [p, h, low] of bodies)
      for (let s = 0; s <= h; s += 0.5) {
        const q = along(p, s),
          dx = q[0] - TOWER[0],
          dy = q[1] - TOWER[1]
        if (q[2] < 80)
          tower = Math.min(
            tower,
            (q[2] < 72 ? Math.max(Math.abs(dx), Math.abs(dy)) - 4.2 : 9) - RADIUS,
            Math.abs(q[2] - ARM_Z - o.lift) < 2 ? Math.hypot(dx, dy) - 6.7 - RADIUS : 99,
          )
        if (Math.abs(q[2] - ARM_Z - o.lift) < 1.2)
          for (const side of [-1, 1]) {
            const a = (side * o.open * Math.PI) / 180,
              c = Math.cos(a),
              n = Math.sin(a),
              u = dx * c + dy * n,
              v = -dx * n + dy * c - side * ARM_Y
            if (u > 5 && u < ARM_LONG) {
              const g = Math.abs(v) - armR(u) - RADIUS
              if (g < arm) {
                arm = g
                armAt = t
              }
            }
          }
        if (low && s === 0)
          table = Math.min(table, Math.hypot(q[0] - PAD[0], q[1] - PAD[1]) < 9 ? q[2] - PAD[2] : 99, q[2])
      }
    if (o.open < OPEN - 0.1 && o.open > 0.1 && t > BACK) expect(along(o.booster, 0)[2]).toBeLessThan(PAD[2] + LIFT + 14)
  }
  console.log(
    `smallest gap: tower ${tower.toFixed(2)} m, arms ${arm.toFixed(2)} m at ${armAt.toFixed(1)} s, table ${table.toFixed(3)} m`,
  )
  expect(tower).toBeGreaterThan(1)
  expect(arm).toBeGreaterThan(0.1)
  expect(table).toBeGreaterThan(-0.01)
})
test('walking pace before the catch, and the shown moment does not depend on the way there', () => {
  launchAt(CATCH - 1.3, o)
  const z = o.booster[2]
  launchAt(CATCH - 0.3, o)
  expect(z - o.booster[2]).toBeGreaterThan(0.5)
  expect(z - o.booster[2]).toBeLessThan(2.4)
  const a = newPose()
  launchAt(10.3, a)
  for (let t = 0; t < 10; t += 0.7) launchAt(t, o)
  launchAt(10.3, o)
  expect(JSON.stringify(o)).toBe(JSON.stringify(a))
  expect(board(0.2)).toBe('READY')
  /* the count begins when the camera has tower and rocket side by side. A clear 3, 2, 1 before every launch; before: T-00:03 */ expect(
    board(COUNT - 2.9),
  ).toBe('3')
  expect(board(COUNT - 1.5)).toBe('2')
  expect(board(COUNT - 0.5)).toBe('1')
  expect(board(COUNT + 0.1)).toBe('LIFTOFF')
  expect(board(CATCH + 1)).toBe('CAUGHT!')
  expect(SHOW).toBeGreaterThan(15)
  expect(SHOW).toBeLessThan(18)
})
test('both stages are out of the picture between lift-off and return; the ship does not come back', () => {
  for (let t = GONE; t <= BACK; t += 0.05) {
    launchAt(t, o)
    expect(o.boosterSeen).toBe(0)
    expect(o.booster[2]).toBeGreaterThan(HIDE)
  }
  for (let t = BACK; t < LENGTH; t += 0.1) {
    launchAt(t, o)
    expect(o.shipSeen).toBe(0)
  }
  launchAt(CATCH, o)
  expect(o.boosterSeen).toBe(1)
})
test('ready at the end; can be cut off at any time', () => {
  const a = newPose(),
    b = newPose()
  launchAt(0, a)
  launchAt(LENGTH, b)
  for (const k of ['booster'] as const) for (let i = 0; i < 5; i++) expect(a[k][i]).toBeCloseTo(b[k][i], 6)
  for (const k of ['lift', 'open', 'fire', 'glow', 'water'] as const) expect(a[k]).toBeCloseTo(b[k], 6)
  for (let t = 0; t < LENGTH; t += 1.7) {
    const l = new Launch(b0 as any)
    l.start(0)
    for (let i = 0; i < t * 30; i++) l.step(1 / 30, i / 30, false, false)
    l.cut()
    expect(l.running).toBe(false)
    expect(l.pose.fire).toBe(0)
    expect(l.pose.booster[2]).toBeCloseTo(PAD[2], 6)
    expect(l.start(99)).toBe(true)
  }
})
const b0 = {
  id: 'x',
  name: '',
  kind: 'company',
  outline: [
    [0, 0],
    [9, 0],
    [9, 9],
    [0, 9],
  ],
  height: 5,
  launch: {},
} as const
// no waiting for the next rocket. Whenever the pad is in the picture it flies again within five seconds after the catch (before: every 300 s, only with the cab near)
test('running mode: one flight after the other while somebody looks, at most five seconds from the catch to the engines, nothing jumps; it ends out of the picture, ready with a ship', () => {
  const l = new Launch(b0 as any),
    D = 1 / 60
  let caught = -1,
    wait = 0,
    first = -1,
    jump = 0,
    t = 0
  const was = new Float64Array(6),
    now = new Float64Array(6)
  for (let i = 0; i < 120 / D; i++) {
    t = i * D
    const z = l.t
    l.step(D, t, true, true)
    if (first < 0 && l.pose.fire > 0.02) first = t
    if (z < CATCH && l.t >= CATCH) caught = t
    if (caught > 0 && l.t < BACK && l.pose.fire > 0.05 && l.t > 0) {
      wait = Math.max(wait, t - caught)
      caught = -1
    }
    const p = l.pose
    now.set([p.booster[2], p.lift, p.open, p.bridge, l.running && !p.shipSeen ? 0 : 1, 0])
    if (i)
      for (let k = 0; k < 4; k++)
        if (k || (p.boosterSeen > 0.9 && Math.abs(l.t - BACK) > 0.1))
          jump = Math.max(jump, Math.abs(now[k] - was[k]) / (k > 1 ? 4 : 1))
    was.set(now)
  }
  console.log(
    `running mode: ${l.launches} flights in 2 min, first fire after ${first.toFixed(1)} s, from catch to fire ${wait.toFixed(2)} s, largest step in one picture ${jump.toFixed(2)}`,
  )
  expect(first).toBeLessThan(5)
  expect(wait).toBeLessThan(5)
  expect(wait).toBeGreaterThan(3)
  expect(l.launches).toBeGreaterThan(5)
  expect(jump).toBeLessThan(2.5)
  const n = l.launches
  for (let i = 0; i < 40 / D; i++) l.step(D, (t += D), false, true)
  expect(l.launches).toBe(n)
  expect(l.busy).toBe(false)
  const a = newPose()
  launchAt(0, a)
  expect(l.pose.shipSeen).toBe(1)
  expect(l.pose.bridge).toBe(0)
  expect(l.pose.booster[2]).toBe(a.booster[2])
  let back = 0
  while (l.pose.fire < 0.05 && back < 9) {
    l.step(D, (t += D), true, true)
    back += D
  }
  expect(back).toBeLessThan(5)
})
test('the long launch keeps its full count, and goes over into the running mode', () => {
  const l = new Launch(b0 as any)
  l.start(0)
  let t = 0
  while (l.pose.fire < 0.5) {
    l.step(1 / 60, (t += 1 / 60), true, true)
    expect(l.launches).toBe(1)
  }
  expect(t).toBeGreaterThan(COUNT - 0.5)
  while (l.launches < 2 && t < 60) l.step(1 / 60, (t += 1 / 60), true, true)
  expect(t).toBeLessThan(CATCH + 6.5)
  expect(l.short).toBe(true)
})
test('three seconds are counted before every launch: at the stop, by a click, one after the other from above, and in the opening, there up to the hit of the music', () => {
  const D = 1 / 60,
    count = (go: (t: number) => Launch, seconds: number): number[] => {
      const at = [0, 0, 0]
      const out: number[] = []
      let was = 0
      for (let i = 0; i < seconds / D; i++) {
        const l = go(i * D),
          n = figure(l.t)
        if (l.running && n) at[n - 1] += D
        if (was === 1 && !n) {
          for (const s of at) expect(s).toBeCloseTo(1, 1)
          expect(l.pose.open).toBeGreaterThan(OPEN - 0.5)
          expect(l.pose.water).toBeGreaterThan(0.95)
          out.push(i * D)
          at.fill(0)
        }
        was = n
      }
      return out
    }
  const step =
      (l: Launch) =>
      (t: number): Launch => {
        l.step(D, t, true, true)
        return l
      },
    a = new Launch(b0 as any)
  a.start(0)
  expect(count(step(a), 60).length).toBeGreaterThan(3)
  const b = new Launch(b0 as any)
  b.start(0, false, true)
  expect(count(step(b), 4)[0]).toBeCloseTo(3, 1)
  const c = new Launch(b0 as any),
    hit = count(t => {
      c.quick(t)
      return c
    }, 12)
  expect(hit.length).toBe(1)
  expect(hit[0]).toBeCloseTo(TITLE_TO, 1)
})
test('few pieces', () => {
  const c = new Clouds()
  let most = 0,
    conf = 0
  const q = new Float64Array(5)
  for (let t = 0; t < LENGTH; t += 0.1) {
    c.update(t, 0)
    most = Math.max(most, c.count)
    let n = 0
    for (let i = 0; i < 70; i++) if (confetti(i, t, q)) n++
    conf = Math.max(conf, n)
  }
  console.log(`most clouds at once ${most}, confetti ${conf}`)
  expect(most).toBeLessThan(c.max)
})
