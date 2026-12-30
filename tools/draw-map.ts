/** Draws the worked-out map as SVG: node tools/draw-map.ts city out/city.svg */
import { writeFileSync } from 'node:fs'
import { LANE, LOOP, Net } from '../src/sim/net.ts'
import { readMap } from './city-files.ts'
import type { P2 } from '../src/sim/mapformat.ts'
import { centroid } from '../src/sim/geom.ts'
const [f, o] = process.argv.slice(2),
  m = readMap(f),
  n = new Net(m),
  q = Math.SQRT1_2
const px = (x: number, y: number): string => `${((x + y) * q).toFixed(2)},${(-(y - x) * q).toFixed(2)}`,
  poly = (p: P2[], a: string): string => `<polygon points="${p.map(v => px(v[0], v[1])).join(' ')}" ${a}/>`
const path = (x: ArrayLike<number>, y: ArrayLike<number>, a: string): string =>
  `<polyline fill="none" points="${Array.from({ length: x.length }, (_, i) => px(x[i], y[i])).join(' ')}" ${a}/>`
let s = m.water.map(w => poly(w, 'fill="#6fb3c4"')).join('')
for (const r of n.roads)
  s += path(r.line.x, r.line.y, `stroke="#d8cfbf" stroke-width="${r.def.width + 6}" stroke-linejoin="round"`)
for (const r of n.roads)
  s += path(r.line.x, r.line.y, `stroke="#46413d" stroke-width="${r.def.width}" stroke-linejoin="round"`)
for (const b of m.buildings)
  s += poly(
    b.outline,
    `fill="${{ company: '#f4efe4', filler: '#e5d8c2', house: '#d89b78', garage: '#c05f41', title: '#ed1b16' }[b.kind]}" fill-opacity=".8" stroke="#333" stroke-width=".2"`,
  )
for (const z of n.zebras) s += path(z.line.x, z.line.y, 'stroke="#fff" stroke-width="3.2" stroke-dasharray=".5 .5"')
for (let i = 0; i < n.links; i++)
  s += path(
    n.lines[i].x,
    n.lines[i].y,
    `stroke="${n.kind[i] === LANE ? '#ffd34d' : n.kind[i] === LOOP ? '#888' : '#ff8a3d'}" stroke-width=".35"`,
  )
for (const w of n.walks)
  s += path(w.line.x, w.line.y, `stroke="${['#2a64c8', '#7a2ac8', '#19a35a'][w.kind]}" stroke-width=".35"`)
for (const l of n.tour.links)
  s += path(n.lines[l].x, n.lines[l].y, 'stroke="#fff" stroke-width="1" stroke-opacity=".5"')
for (const p of n.pieces)
  s += `<circle cx="${px(p.at[0], p.at[1]).split(',')[0]}" cy="${px(p.at[0], p.at[1]).split(',')[1]}" r=".5" fill="#fff"/>`
for (const p of n.spots) {
  const [x, y] = px(p.at[0], p.at[1]).split(',')
  s += `<circle cx="${x}" cy="${y}" r="1" fill="#e0218a"/>`
}
for (const p of m.shots ?? []) {
  const [x, y] = px(p.place[0], p.place[1]).split(',')
  s += `<circle cx="${x}" cy="${y}" r="1.2" fill="#111" stroke="#fff" stroke-width=".3"/>`
}
for (const t of n.stops) {
  const l = n.lines[t.lane],
    k = Math.round(t.s / l.step),
    [x, y] = px(l.x[k], l.y[k]).split(',')
  s += `<circle cx="${x}" cy="${y}" r="1.5" fill="#e33"/>`
}
for (const b of m.buildings)
  if (b.kind === 'company') {
    const [x, y] = px(...centroid(b.outline)).split(',')
    s += `<text x="${x}" y="${y}" font-size="5" text-anchor="middle" font-family="Inter,sans-serif">${b.name}</text>`
  }
for (const j of n.junctions) {
  const [x, y] = px(j.at[0], j.at[1]).split(',')
  s += `<circle cx="${x}" cy="${y}" r="1" fill="#0af"/>`
}
const c = m.area.map(p => px(p[0], p[1]).split(',').map(Number)),
  a = Math.min(...c.map(p => p[0])) - 30,
  b = Math.min(...c.map(p => p[1])) - 30,
  w = Math.max(...c.map(p => p[0])) + 30 - a,
  h = Math.max(...c.map(p => p[1])) + 30 - b
writeFileSync(
  o,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a} ${b} ${w} ${h}" width="${Math.round(w * 4)}" height="${Math.round(h * 4)}"><rect x="${a}" y="${b}" width="${w}" height="${h}" fill="#a9b98a"/>${s}</svg>`,
)
