import * as T from 'three'
import type { World } from '../sim/world.ts'
import type { Show } from '../show/show.ts'
import { clamp, centroid } from '../sim/geom.ts'
import { P, type Growth, PARTS } from '../show/growth.ts'
import { has, LEVELS, moving, triangles, type Level } from '../models.ts'
import type { Feed } from './feed.ts'
import { Model, type Light } from './model.ts'
import { baked, tiles } from '../blocks.ts'
import { Fallen } from './fallen.ts'
import { CACTI } from '../show/dino.ts'
import { STIRS, stir } from './more.ts'
import { Crowd } from './crowd.ts'

/** Real dots of the screen per metre from which on a level is shown. The next simpler one is only used where its difference is below about one dot (measured on the files: tiny is up to half a metre off, far about 10 cm, middle about 4 cm). */
const WORTH: Record<(typeof LEVELS)[number], number> = { near: 24, middle: 9, far: 2, tiny: 0 }
/** light of the open sky, for a model that is not in the baked city yet */ const OPEN = [0.56, 0.53, 0.5] as const
/** the level a company comes in first */ export const SMALL = (id: string): Level => (has(id, 'tiny') ? 'tiny' : 'far')
/** Every company that has a real model: places it, picks the detail level, moves the parts named live_. */
interface Real {
  i: number
  id: string
  model: Model
  x: number
  y: number
  z: number
  r: number
  high: number
  level: number
  site: number
  /** seconds since each level was last of use */ idle: number[]
  /** picture points per metre now, and at the most within the next seconds */ size: number
  soon: number
  seen: boolean
}
const SITES = ['live_site_1', 'live_site_2', 'live_site_3'],
  /** metres down to the terrace */ DROP = [7.6, 10.4, 2.9],
  soft = (u: number): number => {
    const k = clamp(u, 0, 1)
    return k * k * (3 - 2 * k)
  }
const CACTUS = Array.from({ length: CACTI }, (_, i) => `live_cactus_${i + 1}`),
  ARMS = ['', 'live_arm_1', 'live_arm_2', 'live_arm_3', 'live_arm_4'],
  WAVE = ['', 'live_wave_1', 'live_wave_2', 'live_wave_3'],
  SNEAK = ['', 'live_sneak_1', 'live_sneak_2', 'live_sneak_3', 'live_sneak_4', 'live_sneak_5', 'live_sneak_6']
export class Reals {
  readonly list: Real[] = []
  private by = new Map<string, Real>()
  private world: World
  private show: Show
  private grow: Growth
  private G = new Float32Array(PARTS)
  private E = new T.Euler()
  private Q = new T.Quaternion()
  private A = new T.Matrix4()
  private B = new T.Matrix4()
  private way = new Float64Array(4)
  private pts = new Float64Array(12)
  private o = new Float64Array(2)
  /** look ahead along the way (link parameter off=ahead) */ ahead = true
  /** ground shadows of models that are not in the baked city */ private fallen: { f: Fallen; site: number }[] = []
  shadows(gl: T.WebGLRenderer, g: number, done: boolean): void {
    for (const q of this.fallen) {
      const s = this.grow.sites[q.site]
      q.f.update(gl, done ? 1 : Math.max(0, Math.min(1, (g - s.start) / s.seconds - 0.7) / 0.3))
    }
  }
  /** films for big screens, by company */ films: Map<string, T.Material> | null = null
  constructor(
    world: World,
    show: Show,
    env: T.Texture,
    scene: T.Scene,
    feed: Feed,
    light: ((id: string) => Light) | null = null,
  ) {
    this.world = world
    this.show = show
    this.grow = show.growth
    const at = new Map(show.growth.sites.map((s, i) => [s.building, i]))
    world.net.map.buildings.forEach((b, i) => {
      if (!has(b.id, 'far') && !has(b.id, 'tiny')) return
      const c = b.model?.at ?? centroid(b.outline),
        site = at.get(b.id) ?? 0,
        S = show.growth.sites[site],
        m = new Model(
          b.id,
          env,
          feed,
          S,
          light && baked(c[0], c[1])
            ? tiles?.own?.includes(b.id)
              ? { ...light(b.id), own: () => OPEN, bare: !!tiles.bare?.includes(b.id) }
              : light(b.id)
            : null,
        )
      m.root.name = b.id
      m.root.position.set(c[0], c[1], 0)
      m.root.rotation.z = ((b.model?.turn ?? 0) * Math.PI) / 180
      scene.add(m.root)
      const r: Real = {
        i,
        id: b.id,
        model: m,
        x: S.x,
        y: S.y,
        z: b.height / 2,
        r: S.r,
        high: b.height,
        level: 3,
        site,
        idle: [0, 0, 0, 0],
        size: 0,
        soon: 0,
        seen: true,
      }
      this.list.push(r)
      this.by.set(b.id, r)
      if (light && tiles?.own?.includes(b.id))
        this.fallen.push({ f: new Fallen(scene, m, c[0], c[1], S.r, b.height), site })
    })
    for (const t of world.net.map.things ?? []) {
      if (baked(t.at[0], t.at[1])) continue
      if (!has(t.id, 'tiny') && !has(t.id, 'far')) continue
      const site = at.get(t.id) ?? 0,
        S = show.growth.sites[site],
        m = new Model(t.id, env, feed, S)
      m.root.name = t.id
      m.root.position.set(t.at[0], t.at[1], 0)
      m.root.rotation.z = (t.turn * Math.PI) / 180
      scene.add(m.root)
      const r: Real = {
        i: -1,
        id: t.id,
        model: m,
        x: t.at[0],
        y: t.at[1],
        z: t.size[2] / 2,
        r: Math.max(t.size[0], t.size[1]) / 2,
        high: t.size[2],
        level: 3,
        site,
        idle: [0, 0, 0, 0],
        size: 0,
        soon: 0,
        seen: true,
      }
      this.list.push(r)
      this.by.set(t.id, r)
    }
  }
  /** The smallest level of everything; to be waited for before the first picture. */
  /** the moving parts keep step with the building they stand on */ steps(last: (owner: string) => number): void {
    for (const r of this.list) r.model.steps(last('plot:' + r.id))
  }
  of(id: string): Model | null {
    return this.by.get(id)?.model ?? null
  }
  /** The opening begins or is over. */
  opening(on: boolean): void {
    for (const r of this.list) r.model.opening(on)
    this.crowd?.use(!on)
  }
  /** all that is far away in one drawing */ crowd: Crowd | null = null
  gather(lit: <M extends T.Material>(m: M) => M): Crowd | null {
    const all = this.list.flatMap(r => r.model.far())
    return (this.crowd = all.length > 8 ? new Crowd(all, lit) : null)
  }
  /** Detail by size in the picture. scale: pixels per metre in the view from above, or pixels per metre at one metre distance. What the cab will need within the next eight seconds is fetched now, the most urgent first; what is far behind is given back after a while. */
  levels(
    flat: boolean,
    scale: number,
    ex: number,
    ey: number,
    ez: number,
    off: boolean,
    dt: number,
    near: number,
    inside: (x: number, y: number, z: number, r: number) => boolean = () => true,
    room = 200_000,
    focus: ((id: string) => boolean) | null = null,
    coming = '',
  ): void {
    const C = this.world.cab,
      T0 = this.world.traffic,
      P = this.pts,
      tour = this.ahead && near > 0 && !off
    let n = 0
    if (tour)
      for (const d of [12, 28, 48, 72]) {
        if (C.mode === 0 && T0.mode[0] === 0) {
          T0.onWay(0, d, this.way)
          P[n * 2] = this.way[0]
          P[n * 2 + 1] = this.way[1]
        } else {
          P[n * 2] = C.x + Math.cos(C.h) * d
          P[n * 2 + 1] = C.y + Math.sin(C.h) * d
        }
        n++
      }
    let todo: Real | null = null,
      first = 0,
      want: Level = 'tiny',
      busy = 0,
      left = room
    const L = this.list,
      at = (r: Real, x: number, y: number, z: number, s: number): number =>
        s / Math.max(4, Math.hypot(r.x - x, r.y - y, r.z - z) - r.r)
    // what every one would like by its size in the picture
    for (const r of L) {
      r.size = (flat ? scale : at(r, ex, ey, ez, scale)) * (focus?.(r.id) ? 3 : 1)
      r.soon = r.size
      for (let i = 0; i < n; i++) r.soon = Math.max(r.soon, at(r, P[i * 2], P[i * 2 + 1], 1.5, near))
      if (r.id === coming) r.soon = Math.max(r.soon, WORTH.near * 1.3)
      r.seen = inside(r.x, r.y, r.z, r.r * 1.35 + 8)
      if (r.seen) left -= triangles(r.id, LEVELS[3])
    }
    // the triangles are shared out, the biggest in the picture first; only one heavy house at a time in full detail
    L.sort(
      (a, b) => (b.seen ? b.size * (focus?.(b.id) ? 100 : 1) : 0) - (a.seen ? a.size * (focus?.(a.id) ? 100 : 1) : 0),
    )
    /* the one that is being shown comes before all others */ let full = false
    for (const r of L) {
      const s = r.size,
        soon = r.soon,
        was = r.level
      let k = was
      while (k > 0 && s > WORTH[LEVELS[k - 1]] * 1.1) k--
      while (k < 3 && s < WORTH[LEVELS[k]] * 0.85) k++
      if (off) k = Math.max(k, 1)
      while (
        k < 3 &&
        (!has(r.id, LEVELS[k]) ||
          (k === 0 && full && triangles(r.id, 'near') > 40_000) ||
          (r.seen &&
            !moving(r.id) &&
            !focus?.(r.id) &&
            r.id !== coming &&
            triangles(r.id, LEVELS[k]) - triangles(r.id, LEVELS[3]) > left + (k === was ? 9000 : 0)))
      )
        k++
      if (r.seen) left -= triangles(r.id, LEVELS[k]) - triangles(r.id, LEVELS[3])
      if (k === 0 && triangles(r.id, 'near') > 40_000) full = true
      r.level = k
      r.model.show(LEVELS[k])
      r.model.trim(focus?.(r.id) ? s / 3 : s)
      let q = k
      while (q > 0 && soon > WORTH[LEVELS[q - 1]]) q--
      while (q < 3 && !has(r.id, LEVELS[q])) q++
      if (off) q = Math.max(q, 1)
      if (r.model.asking) busy++
      else
        for (const l of q < k ? [k, q] : [k])
          if (!r.model.has(LEVELS[l]) && soon > first) {
            first = soon
            todo = r
            want = LEVELS[l]
            break
          }
      for (let l = 0; l < 2; l++)
        if (l >= q - 0 && soon > WORTH[LEVELS[l]] * 0.55) r.idle[l] = 0
        else if (!off && (r.idle[l] += dt) > 8 && r.model.ready(LEVELS[l])) {
          r.model.drop(LEVELS[l])
          r.idle[l] = 0
        }
    }
    if (todo && busy < 2) void todo.model.ask(want)
  }
  private moved = (m: Model, name: string, x: number, y: number, z: number, up = 0): void =>
    this.turn(m, name, x, y, z, up)
  private turn(m: Model, name: string, x: number, y: number, z: number, up = 0): void {
    const o = m.parts.get(name),
      rest = m.rest.get(name)
    if (!o || !rest) return
    rest.decompose(o.position, o.quaternion, o.scale)
    o.quaternion.multiply(this.Q.setFromEuler(this.E.set(x, y, z)))
    o.position.z += up
  }
  /** g: seconds of the opening; done: it is over. Parts that move grow with their building because their shader knows the site; before that they stand still. */
  update(t: number, g: number, done: boolean, list: Uint8Array | null = null): void {
    const C = this.world.cab
    for (const r of this.list) {
      const m = r.model,
        s = done ? 1 : (this.grow.at(r.site, g, this.G), this.G[P.ground])
      m.root.visible = s > 0 && (!done || !list || r.i < 0 || list[r.i] === 1)
      if (!m.root.visible) continue
      const near = clamp(1.6 - Math.hypot(C.x - r.x, C.y - r.y) / (r.r + 14), 0, 1),
        hello = near * near * (3 - 2 * near)
      if (STIRS.has(r.id)) {
        if (done) {
          const a = Math.atan2(C.y - r.y, C.x - r.x) - m.root.rotation.z + Math.PI / 2
          stir(
            r.id,
            m,
            t,
            hello,
            this.moved,
            t - (this.show.touched.get(r.id) ?? -1e9),
            Math.atan2(Math.sin(a), Math.cos(a)),
          )
        }
        continue
      }
      switch (r.id) {
        case 'spacex':
          if (done) {
            this.turn(
              m,
              'live_boat_1',
              0.03 * Math.sin(t * 0.9),
              0.02 * Math.sin(t * 0.7),
              0.04 * Math.sin(t * 0.13),
              0.07 * Math.sin(t * 0.8),
            )
            this.turn(
              m,
              'live_boat_2',
              0.03 * Math.sin(t * 0.8 + 2),
              0.02 * Math.sin(t * 0.6),
              0.05 * Math.sin(t * 0.11 + 1),
              0.07 * Math.sin(t * 0.75 + 2),
            )
            // the barge rides on the water, the hall opens and shuts, one astronaut is late and runs, the cold air at the tank drifts
            this.turn(
              m,
              'live_barge',
              0.012 * Math.sin(t * 0.6),
              0.008 * Math.sin(t * 0.47 + 1),
              0,
              0.05 * Math.sin(t * 0.55),
            )
            const u = t % 24,
              open = 1.5 * (u < 4 ? soft(u / 4) : u < 14 ? 1 : 1 - soft((u - 14) / 4))
            this.turn(m, 'live_bay_door_l', 0, 0, 0)
            this.turn(m, 'live_bay_door_r', 0, 0, 0)
            const l = m.parts.get('live_bay_door_l'),
              d = m.parts.get('live_bay_door_r')
            if (l) l.position.x -= open
            if (d) d.position.x += open
            this.turn(
              m,
              'live_late_astronaut',
              0.07 * Math.sin(t * 7),
              0,
              0.05 * Math.sin(t * 7),
              0.16 * Math.abs(Math.sin(t * 7)),
            )
            const s = m.parts.get('live_steam'),
              q = m.rest.get('live_steam')
            if (s && q)
              s.position.set(
                q.elements[12] + 0.25 * Math.sin(t * 0.8),
                q.elements[13],
                q.elements[14] + 0.18 * Math.sin(t * 1.3),
              )
          }
          break
        // the robot looks round, waves when the cab is near, its speech bubble bobs, the cage door swings open while birds come out
        case 'xai': {
          const F = this.show.flocks.find(f => f.building === r.id),
            a = F ? F.sinceOut(t) : 99,
            open = a < 5 ? Math.sin(Math.PI * clamp(a / 5, 0, 1)) ** 0.5 : 0
          this.turn(
            m,
            'live_head',
            0,
            done ? 0.04 * Math.sin(t * 1.1) : 0,
            done ? 0.32 * Math.sin(t * 0.37) * (1 - hello) : 0,
          )
          this.turn(m, 'live_arm', 0, done ? 0.06 * Math.sin(t * 0.9) + hello * 0.3 * Math.sin(t * 4.4) : 0, 0)
          this.turn(m, 'live_bubble', 0, 0, 0, done ? 0.16 * Math.sin(t * 1.3) : 0)
          this.turn(m, 'live_nest', 0, 0, done ? -1.5 * open : 0)
          break
        }
        case 'spotify': {
          const bpm = this.world.net.map.buildings[r.i].pulse?.bpm ?? 96,
            u = (t * bpm) / 60
          for (let k = 1; k <= 3; k++) {
            const n = WAVE[k],
              o = m.parts.get(n)
            this.turn(m, n, 0, 0, 0)
            if (o && done) o.scale.multiplyScalar(1 + 0.035 * Math.max(0, Math.sin(2 * Math.PI * (u / 2 - k * 0.13))))
          }
          break
        }
        case 'nvidia':
          this.turn(m, 'live_fan_l', 0, 0, done ? -t * 1.9 : 0)
          this.turn(m, 'live_fan_r', 0, 0, done ? t * 1.9 : 0)
          break
        case 'hugging-face': {
          const a = 0.05 * Math.sin(t * 0.9) + hello * (0.16 + 0.1 * Math.sin(t * 2.6))
          this.turn(m, 'live_hand_l', 0, 0, done ? -a : 0)
          this.turn(m, 'live_hand_r', 0, 0, done ? a : 0)
          this.turn(m, 'live_door_l', 0, 0, 0)
          this.turn(m, 'live_door_r', 0, 0, 0)
          if (done) {
            const l = m.parts.get('live_door_l'),
              d = m.parts.get('live_door_r')
            if (l) l.position.x -= 1.6 * hello
            if (d) d.position.x += 1.6 * hello
          }
          /* open while the cab is there */ const c = m.parts.get('live_cleaner'),
            q = m.rest.get('live_cleaner')
          if (c && q && done) {
            c.position.setFromMatrixPosition(q)
            c.position.x -= 1.2 * (1 - Math.cos(t * 0.22))
            c.position.z += 0.04 * Math.sin(t * 1.7)
          }
          break
        }
        // the needle of the gauge turns from E to F (156 degrees), a drop falls while it is drunk, the last truck backs in from ahead and drives off again
        case 'openai': {
          const k = this.show.tanks.find(k => k.building === r.id)
          if (!k || !done) break
          k.at(t)
          {
            const c = m.parts.get('live_cursor')
            if (c) c.visible = t % 1.06 < 0.6
          }
          this.turn(m, 'live_gauge', 0, ((156 * Math.PI) / 180) * k.level, 0)
          this.turn(m, 'live_duck', 0, 0.05 * Math.sin(t * 1.3), 0.5 * Math.sin(t * 0.21), 0.03 * Math.sin(t * 1.7))
          const tr = m.parts.get('live_truck'),
            q = m.rest.get('live_truck')
          if (tr && q) {
            this.turn(m, 'live_truck', 0, 0, 0)
            tr.translateX(9 * (1 - k.truck))
            tr.scale.setScalar(Math.max(0.001, k.seen))
            tr.visible = k.seen > 0
          }
          {
            // six people creep up to the duck on tiptoe, stop when it might look, and run back
            const D = m.rest.get('live_duck'),
              u = t % 17,
              far = !done
                ? 0
                : u < 7
                  ? Math.floor(u / 1.15) * 0.42 + 0.42 * clamp((u % 1.15) / 0.5, 0, 1)
                  : u < 10
                    ? 2.94
                    : u < 11.2
                      ? 2.94 * (1 - (u - 10) / 1.2)
                      : 0
            if (D)
              for (let i = 1; i < 7; i++) {
                this.turn(
                  m,
                  SNEAK[i],
                  0,
                  0,
                  0,
                  u < 7
                    ? 0.06 * Math.sin(Math.PI * clamp((u % 1.15) / 0.5, 0, 1))
                    : u > 10 && u < 11.2
                      ? Math.abs(Math.sin(t * 14 + i)) * 0.12
                      : 0,
                )
                const o = m.parts.get(SNEAK[i])
                if (o) {
                  const dx = D.elements[12] - o.position.x,
                    dy = D.elements[13] - o.position.y,
                    n = Math.hypot(dx, dy) || 1,
                    k = Math.min(far, Math.max(0, n - 2.6)) / n
                  o.position.x += dx * k
                  o.position.y += dy * k
                }
              }
          }
          const dr = m.parts.get('live_drop')
          if (dr && m.rest.has('live_drop')) {
            const u = (t * (k.drinking ? 0.9 : 0.4)) % 1
            this.turn(m, 'live_drop', 0, 0, 0, u < 0.45 ? 0 : -4.9 * ((u - 0.45) / 0.55) ** 2)
            dr.scale.setScalar(u < 0.45 ? 0.25 + u * 1.6 : 1)
          }
          break
        }
        // the plug pushes at the socket, does not fit and slips back; last year's and this year's phone hop in turn; the apple falls, bounces off a head and hangs there again
        case 'apple': {
          const u = t % 5.2,
            push = !done
              ? 0
              : u < 1.6
                ? 1.6 * (u / 1.6) ** 2
                : u < 3
                  ? 1.6 + 0.09 * Math.sin((u - 1.6) * 34) * (u < 2.8 ? 1 : 0)
                  : 1.6 * (1 - clamp((u - 3) / 0.5, 0, 1)) ** 2,
            plug = m.parts.get('live_plug')
          this.turn(m, 'live_plug', 0, 0, u > 1.6 && u < 2.8 && done ? 0.012 * Math.sin(u * 41) : 0)
          if (plug) plug.translateX(push)
          const h = (k: number): number => {
            const v = (t * 0.45 + k * 0.5) % 1
            return !done || v > 0.3 ? 0 : 0.32 * Math.sin((v / 0.3) * Math.PI)
          }
          this.turn(m, 'live_phone_1', 0, 0, 0, h(0))
          this.turn(m, 'live_phone_2', 0, 0, 0, h(1))
          const a = m.parts.get('live_apple'),
            v = t % 9
          this.turn(m, 'live_apple', 0, 0, 0)
          if (a && done) {
            const f = v - 5
            if (f > 0 && f < 0.52) a.position.z -= 4.9 * f * f
            else if (f >= 0.52 && f < 1.35) {
              const q = f - 0.52
              a.position.z += -1.32 + 2.6 * q - 4.9 * q * q
              a.position.y -= 1.1 * q
              a.position.x += 0.8 * q
            }
            a.scale.setScalar(f >= 1.35 ? 0.001 : v < 1.5 ? Math.max(0.001, v / 1.5) : 1)
            a.visible = a.scale.x > 0.01
          }
          break
        }
        // one egg wobbles, from one the lid lifts while founders run out, the unicorn looks round, the one with legs hops on the spot
        case 'ycombinator': {
          const e = this.world.eggs.find(e => e.building === r.id)
          if (e) e.pose(0, t, this.o)
          const k = done ? Math.max(0, Math.sin(t * 0.7)) ** 6 : 0
          this.turn(m, 'live_egg_1', 0.07 * k * Math.sin(t * 13), 0.05 * k * Math.sin(t * 11 + 1), 0)
          this.turn(m, 'live_egg_2', done ? -(this.o[1] * 0.45 + Math.abs(this.o[0]) * 0.8) : 0, 0, 0)
          this.turn(
            m,
            'live_egg_3',
            done ? 0.03 * Math.sin(t * 1.4) : 0,
            0,
            done ? 0.22 * Math.sin(t * 0.4) : 0,
            done ? 0.1 * Math.sin(t * 1.4) : 0,
          )
          this.turn(
            m,
            'live_egg_4',
            done ? 0.06 * Math.sin(t * 9) : 0,
            0,
            0,
            done ? 0.16 * Math.abs(Math.sin(t * 4.5)) : 0,
          )
          break
        }
        // the tower of luggage sways and never falls, the bush with eyes creeps on tiptoe when nobody looks, the bird nods, washing and ladder swing in the wind
        case 'airbnb': {
          this.turn(m, 'live_luggage', done ? 0.022 * Math.sin(t * 0.9) : 0, done ? 0.05 * Math.sin(t * 1.25) : 0, 0)
          this.turn(m, 'live_sheets', done ? 0.13 * Math.sin(t * 1.7) + 0.05 * Math.sin(t * 3.1) : 0, 0, 0)
          this.turn(m, 'live_escape', done ? 0.03 * Math.sin(t * 0.8 + 1) : 0, done ? 0.045 * Math.sin(t * 1.1) : 0, 0)
          const n = t % 6.4,
            dip = n < 1.8 ? Math.sin((n / 0.9) * Math.PI) ** 2 : 0
          this.turn(m, 'live_bird', done ? 0.2 * dip : 0, 0, done ? 0.25 * Math.sin(t * 0.33) : 0)
          const u = t % 14,
            go = u < 4 ? 0 : u < 7 ? (u - 4) / 3 : u < 10 ? 1 : u < 13 ? 1 - (u - 10) / 3 : 0,
            step = done && go > 0 && go < 1 ? Math.abs(Math.sin(u * 7)) : 0
          this.turn(m, 'live_bush', 0, step ? 0.06 * Math.sin(u * 7) : 0, 0, 0.13 * step)
          const b = m.parts.get('live_bush')
          if (b && done) b.position.x -= 2.2 * go * go * (3 - 2 * go)
          break
        }
        // the robot looks after the cab and waves, the star turns, own pictures run on the big screen, the pixel dinosaur jumps over the cacti that come along the roof
        case 'google': {
          const c = this.show.campuses.find(c => c.building === r.id),
            d = this.show.dinos.find(d => d.building === r.id)
          if (c) {
            this.turn(m, 'live_head', 0, 0, done ? c.head : 0)
            this.turn(m, 'live_arm', 0, done ? 1.95 * (1 - c.arm) + c.swing : 0, 0)
            this.turn(m, 'live_star', 0, 0, done ? c.starTurn : 0)
          }
          const film = this.films?.get(r.id) as T.ShaderMaterial | undefined,
            wall = m.parts.get('live_screen'),
            still = m.parts.get('live_film'),
            on = done && !!film && !!wall
          if (still) still.visible = !on
          if (on)
            wall.traverse(o => {
              const q = o as T.Mesh
              if (q.isMesh && q.material !== film) {
                q.material = film
                film.uniforms.down.value = 1
              }
            })
          if (d && done) {
            d.at(t)
            const D = m.rest.get('live_dino'),
              track = m.rest.get('live_cactus_1'),
              o = m.parts.get('live_dino')
            if (D && track && o) {
              const mid = D.elements[12] + 7,
                z = track.elements[14]
              this.turn(m, 'live_dino', 0, d.up > 0 ? -0.12 : d.over ? 0 : 0.05 * Math.sin(t * 22), 0)
              o.position.x = mid
              o.position.z = z + d.up
              for (let k = 0; k < CACTI; k++) {
                const q = m.parts.get(CACTUS[k])
                if (!q) continue
                this.turn(m, CACTUS[k], 0, 0, 0)
                q.position.x = mid + d.cactus[k * 2]
                q.scale.multiplyScalar(Math.max(0.001, d.cactus[k * 2 + 1]))
                q.visible = d.cactus[k * 2 + 1] > 0.02
              }
            }
          }
          break
        }
        // the wheel that waits turns idly, the lift goes up and down, the four arms work, each in its own time
        case 'tesla': {
          this.turn(m, 'live_wheel', 0, done ? t * 0.9 : 0, 0)
          this.turn(m, 'live_lift', 0, 0, 0, done ? 0.9 * Math.sin(t * 0.35) : 0)
          for (let i = 1; i < 5; i++)
            this.turn(m, ARMS[i], 0, 0, done ? 0.45 * Math.sin(t * (0.5 + i * 0.07) + i * 1.7) : 0)
          this.turn(m, 'live_stuck', done ? 0.03 * Math.sin(t * 1.1) : 0, 0, 0)
          // the new cab rolls off the line down the ramp and is fetched back for one more look; the vending tower gives out the car that was sold and takes it back
          const u = t % 11,
            back = !done ? 0 : u < 2.2 ? soft(u / 2.2) : u < 4 ? 1 : 1 - soft((u - 4) / 1.7)
          this.turn(m, 'live_cab', 0, 0, 0)
          m.parts.get('live_cab')?.translateX(-1.9 * back)
          const v = t % 17,
            inside = !done ? 0 : v < 3 ? soft(v / 3) : v < 5 ? 1 : 1 - soft((v - 5) / 2.6),
            sold = m.parts.get('live_sold')
          this.turn(m, 'live_sold', 0, 0, 0)
          if (sold) {
            sold.translateX(-5.4 * inside)
            sold.visible = inside < 0.995
          }
          break
        }
        // the head looks up now and then, the arm waves when the cab is near, the doors open for it
        case 'github': {
          // they pull the request in, a little at a time: a jerk forward on the rollers, then it rolls back
          const tug = t % 3.4,
            pull = !done ? 0 : tug < 0.35 ? soft(tug / 0.35) : tug < 1.6 ? 1 : 1 - soft(Math.min(1, (tug - 1.6) / 1.5))
          this.turn(m, 'live_request', 0, 0, 0)
          const box = m.parts.get('live_request')
          if (box) box.position.x += 0.14 * pull
          const e = m.parts.get('live_eyes')
          this.turn(m, 'live_eyes', 0, 0, 0)
          if (e && done && (t % 5.3 < 0.15 || t % 12.7 < 0.13)) e.scale.z *= 0.15
          this.turn(m, 'live_arm', 0, done ? 0.05 * Math.sin(t * 0.8) + hello * 0.16 * Math.sin(t * 4.2) : 0, 0)
          this.turn(m, 'live_door_l', 0, 0, 0)
          this.turn(m, 'live_door_r', 0, 0, 0)
          if (done) {
            const l = m.parts.get('live_door_l'),
              d = m.parts.get('live_door_r')
            if (l) l.position.x -= 1.7 * hello
            if (d) d.position.x += 1.7 * hello
          }
          break
        }
        case 'cursor': {
          const k = this.show.cranes.find(k => k.building === r.id)
          if (!k || !done) break
          k.at(t)
          if (!m.rest.has('live_crane')) {
            /* the finished crane stands still, only what hangs on it moves */ this.turn(
              m,
              'live_newsign',
              0,
              0.045 * Math.sin(t * 0.8) + 0.012 * Math.sin(t * 2.1),
              0,
            )
            this.turn(m, 'live_letter', 0, 0.07 * Math.sin(t * 1.1) * (0.35 + 0.65 * k.letter), 0)
            break
          }
          this.turn(m, 'live_crane', 0, 0, k.turn)
          this.turn(m, 'live_newsign', 0, k.sway, 0, k.up)
          this.turn(m, 'live_letter', 0, k.letter * 0.22, 0)
          const c = m.parts.get('live_caret')
          if (c) c.visible = k.caret
          break
        }
        // little websites come down on parachutes, start again at the top, and the lamp on the tip turns green for each that has landed
        case 'vercel': {
          let landed = 9
          for (let i = 0; i < 3; i++) {
            const u = (t / 16 + i / 3) % 1,
              o = m.parts.get(SITES[i])
            if (u < 0.3) landed = Math.min(landed, u * 16)
            if (!done) {
              this.turn(m, SITES[i], 0, 0, 0)
              continue
            }
            this.turn(
              m,
              SITES[i],
              0.05 * Math.sin(t * 1.3 + i * 2),
              0.07 * Math.sin(t * 1.1 + i),
              0,
              5 - u * (5 + DROP[i]),
            )
            if (o) o.scale.setScalar(Math.max(0.001, Math.min(1, u * 14, (1 - u) * 14)))
          }
          const step = t * 1.6
          this.turn(m, 'live_spinner', 0, (-(Math.floor(step) + soft((step % 1) * 1.6)) * Math.PI) / 4, 0)
          const p = t % 5.5
          this.turn(m, 'live_sling', 0, 0, done ? 0.05 * Math.exp(-p * 2.2) * Math.sin(p * 17) : 0)
          this.turn(m, 'live_ready', 0, 0, 0)
          const ready = !done || landed < 3.2
          m.parts.get('live_ready')?.traverse(o => {
            const c = ((o as T.Mesh).material as T.MeshStandardMaterial | undefined)?.color
            if (c) ready ? c.setRGB(1, 1, 1) : c.setRGB(400, 0.55, 0.06)
          })
          break
        }
        // the building updates itself, the paper clip leans in and asks, one keeps pressing the button
        case 'microsoft': {
          this.turn(m, 'live_spinner', 0, done ? t * 2.2 : 0, 0)
          this.turn(m, 'live_window', 0, 0, done ? 0.1 * Math.sin(t * 0.9) + 0.04 * Math.sin(t * 2.3) : 0)
          const b = t % 3.7
          this.turn(m, 'live_button', 0, 0, 0, done && b < 0.5 ? -0.3 * Math.sin(b * 2 * Math.PI) : 0)
          this.turn(m, 'live_clip', done ? 0.035 * Math.sin(t * 0.8) : 0, done ? 0.045 * Math.sin(t * 1.3) : 0, 0)
          this.turn(m, 'live_cloud_1', 0, 0, 0, done ? 0.22 * Math.sin(t * 0.6) : 0)
          this.turn(m, 'live_cloud_2', 0, 0, 0, done ? 0.22 * Math.sin(t * 0.5 + 1.9) : 0)
          const q = t % 14,
            k =
              !done || (q > 0.7 && q < 12.6)
                ? 1
                : q <= 0.7
                  ? 1 + 2.2 * (q / 0.7 - 1) ** 3 + 1.2 * (q / 0.7 - 1) ** 2
                  : 1 - soft((q - 12.6) / 0.4)
          this.turn(m, 'live_bubble', 0, 0, 0)
          m.parts.get('live_bubble')?.scale.setScalar(Math.max(0.001, k))
          break
        }
        case 'anthropic': {
          const blink = t % 4.7 < 0.16 || t % 11.3 < 0.14,
            e = m.parts.get('live_eyes')
          if (e) e.scale.z = blink && done ? 0.12 : 1
          this.turn(m, 'live_spark', 0, 0, 0)
          const sp = m.parts.get('live_spark')
          if (sp) sp.scale.setScalar(1 + (done ? 0.04 * Math.sin(t * 1.6) : 0))
          // the arm lifts the piece a little and puts it down again: arm and piece turn about the shoulder together
          const u = (t * 0.16) % 1,
            a = done ? 0.2 * Math.sin(Math.PI * clamp((u - 0.3) / 0.45, 0, 1)) ** 2 : 0,
            R = m.rest.get('live_arm'),
            arm = m.parts.get('live_arm'),
            pc = m.parts.get('live_piece'),
            PR = m.rest.get('live_piece')
          if (R && PR && arm && pc) {
            this.A.makeRotationX(-a).premultiply(R)
            this.A.decompose(arm.position, arm.quaternion, arm.scale)
            this.B.copy(R).invert().multiply(PR)
            this.A.multiply(this.B).decompose(pc.position, pc.quaternion, pc.scale)
          }
        }
      }
    }
  }
  /** which detail levels are loaded: near middle far tiny */
  said(): string {
    const n = [0, 0, 0, 0]
    for (const r of this.list)
      LEVELS.forEach((l, i) => {
        if (r.model.ready(l)) n[i]++
      })
    return `near ${n[0]}, middle ${n[1]}, far ${n[2]}, tiny ${n[3]} of ${this.list.length}`
  }
  /** what the houses in the picture really cost now */ shownTriangles(): number {
    let n = 0
    for (const r of this.list) if (r.seen && r.model.root.visible) n += r.model.triangles
    return n
  }
  get triangles(): number {
    return this.list.reduce((a, r) => a + r.model.triangles, 0)
  }
}
