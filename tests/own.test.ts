import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { CUTS } from '../src/sound/cuts.ts'
import { BEATS_OF, Own, TRICKS } from '../src/sound/own.ts'
import { EVENTS, missing, PLACES, SWITCH } from '../src/sound/places.ts'
test('every small sound has its recording, its event and its switch, and each of the second set is used somewhere', () => {
  expect(missing()).toEqual([])
  const text = (f: string): string =>
    readFileSync(new URL(`../src/sound/${f}.ts`, import.meta.url), 'utf8').replace(/export const SWITCH[^}]*}/, '')
  // one switch for every sound, also for nature and for those that the page makes itself (motor, tyres, arriving, turning light, bridge)
  const all =
      ['sound', 'places', 'ears', 'own', 'tones'].map(text).join('\n') +
      JSON.stringify([PLACES, EVENTS]).replace(/"/g, "'"),
    made = ['hum', 'cab', 'chime', 'blinker', 'joint']
  for (const n of Object.keys(SWITCH)) {
    if (!made.includes(n)) expect(CUTS[n], n).toBeTruthy()
    expect(all.includes(`'${n}'`) || all.includes(`SWITCH.${n}`), n).toBe(true)
  }
  expect(Object.keys(SWITCH).length).toBeGreaterThan(90)
  expect(PLACES.length).toBeGreaterThan(36)
  for (const n of [
    ...Object.values(TRICKS)
      .flat()
      .map(q => q[1]),
    ...BEATS_OF.map(q => q[1]),
  ])
    expect(EVENTS[n], n).toBeTruthy()
})
test('a click is heard once, the ball at most every 12 seconds, and nothing old after a pause', () => {
  const sq = (x: number, y: number) => [
      [x, y],
      [x + 2, y],
      [x + 2, y + 2],
      [x, y + 2],
    ],
    w: any = {
      time: 0,
      cab: { x: 500, y: 0 },
      net: {
        map: {
          buildings: [
            { id: 'pinterest', outline: sq(0, 0) },
            { id: 'theranos', outline: sq(9, 9) },
          ],
        },
      },
    },
    s: any = { touched: new Map() },
    said: [number, string][] = [],
    S: any = {
      play: (n: string) => {
        said.push([w.time, n])
        return true
      },
    },
    o = new Own(w, s)
  for (let i = 0; i < 60 * 60; i++) {
    w.time = i / 60
    if (i === 300) o.begin('pinterest')
    o.step(S, () => true)
  }
  expect(said.filter(q => q[1] === 'wobble').length).toBe(1)
  expect(said.filter(q => q[1] === 'cards').length).toBe(
    2,
  ) /* they fly off, and are pinned up again: no rest over four seconds */
  const b = said.filter(q => q[1] === 'strike').map(q => q[0])
  expect(b.length).toBeGreaterThan(3)
  for (let i = 1; i < b.length; i++) expect(b[i] - b[i - 1]).toBeGreaterThan(12)
  o.begin('pinterest')
  w.time += 30
  const n = said.length
  o.step(S, () => true)
  expect(said.length).toBe(n)
  for (let i = 0; i < 600; i++) {
    w.time += 1 / 60
    o.step(S, () => false)
  }
  expect(said.length).toBe(n)
})
