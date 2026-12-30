import './old.ts'
import { frame } from './ui/edge.ts'
import { city } from './city.ts'
import type { VisitDef } from './sim/mapformat.ts'
import { DT, World } from './sim/world.ts'
import { BACK, DRIVE } from './sim/cab.ts'
import { Rig, VIEWS, type View } from './cam/rig.ts'
import { STAND } from './show/growth.ts'
import { meant, pick, spot } from './cam/pick.ts'
import { SEAT, share } from './cam/seat.ts'
import { BUTTON, SIZE } from './view/panel.ts'
import { Sight } from './cam/sight.ts'
import { Show } from './show/show.ts'
import { Screen } from './show/screen.ts'
import { seated, Stage } from './view/stage.ts'
import { Ui } from './ui/ui.ts'
import { Meter } from './ui/meter.ts'
import { Pace } from './pace.ts'
import { ABOVE, Price, Quality, ROAD, type Scene } from './view/quality.ts'
import { how } from './view/unpack.ts'
import { Moments } from './show/moments.ts'
import { Ears } from './sound/ears.ts'
import { WAIT } from './sound/sound.ts'
import { hands } from './ui/hands.ts'
import { Thumbs } from './ui/thumbs.ts'
import { far, NOTES, pause, step } from './late.ts'
import { Alive, doubted, keptOf, sameTab } from './alive.ts'
import { PACE } from './layer/list.ts'
import { NEARBY } from './layer/layer.ts'
import { after, goBack, keep, kept, placeOf, WITHIN, type Place } from './again.ts'
import { LAST, PHONE, STEPS } from './view/steps.ts'
import { event, Pill, stats, cameFrom, zone } from './stats.ts'
import { Tell } from './tell.ts'
import { NOTES as LAYER } from './layer/layer.ts'
Object.assign(window, { notes: () => [...new Set([...LAYER, ...NOTES])] })

/** The page. Link parameters after the #: intro, reel or tour (what starts); view=seat|behind|wheel|drone|bird|street|film; seed=1; at=company; record=30 (pictures a second, the page then draws only when asked). */
const link = new URLSearchParams(location.hash.slice(1)),
  canvas = document.getElementById('c') as HTMLCanvasElement,
  record = +(link.get('record') ?? 0),
  KEY = 'silicon-city-seen'
const world = new World(city(), { seed: +(link.get('seed') ?? 1), ...(PHONE ? { cars: 44 } : {}) }),
  show = new Show(world)
Object.assign(window, {
  companies: world.net.map.buildings
    .filter(b => (b.kind === 'company' || b.kind === 'garage') && b.state !== 'free' && b.name)
    .map(b => b.name),
}) /* for a browser that cannot draw */

const rig = new Rig(world, undefined, show.growth),
  sight = new Sight(),
  screen = new Screen(world, show),
  stage = new Stage(
    canvas,
    world,
    rig,
    show,
    screen,
    record > 0,
    link.has('smooth') || link.has('strips') ? [+(link.get('smooth') ?? 4), +(link.get('strips') ?? 2)] : null,
  ),
  B = world.net.map.buildings
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
  touch = matchMedia('(pointer: coarse)').matches
/** the fineness this computer could carry the last time */ const FOUND = 'bay-found-2'
let seen = false
try {
  seen = localStorage.getItem(KEY) === '1'
} catch {
  /* private window: the opening simply plays again */
}

/** After the graphics memory was lost: where to go on, and one step lower. level=2 in the link: that step from the start. */
/** the sign by which the next start knows that this page died in front of the visitor */ const alive = record
    ? null
    : new Alive(PHONE),
  hold0 = (window as unknown as { hold(text: string, button?: string): void }).hold
let before = record ? null : kept()
if (alive) {
  const now = Date.now(),
    same = sameTab(),
    s = alive.found(now)
  if (s && doubted(s, same, now, WITHIN)) before = { place: null, step: s.step, lost: [...s.lost, now] }
  else if (s) {
    const q = after(
      keptOf(s),
      PHONE ? Math.max(s.step, 2) /* a phone goes straight to a picture that takes clearly less memory */ : s.step,
      LAST,
      s.place,
      now,
    )
    before = q.kept
    if (!q.again) {
      keep({ ...q.kept, place: null, lost: [] })
      hold0('This device has too little memory left just now. Closing other tabs can help.', 'Try again')
      await new Promise(() => {
        /* until the button is pressed */
      })
    }
  }
}
const back: Place | null = before?.place ?? null
let level = Math.min(LAST, Math.max(0, link.has('level') ? Math.trunc(+link.get('level')!) || 0 : (before?.step ?? 0))),
  stopped = false
if (before) keep({ ...before, place: null }) /* the place is used once, the step stays as long as the tab is open */
let started = false
/** what the sign says */ const sign = (): { place: Place | null; step: number; lost: number[] } => ({
  place: started ? placeOf(world, rig) : back,
  step: level,
  lost: before?.lost ?? [],
})
if (alive) {
  if (!document.hidden) alive.beat(Date.now(), sign, true)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) alive.gone()
    else alive.beat(Date.now(), sign, true)
  })
  addEventListener('pagehide', () => {
    alive.gone()
  })
  addEventListener('pageshow', () => {
    if (!document.hidden) alive.beat(Date.now(), sign, true)
  })
}
canvas.addEventListener('webglcontextlost', () => {
  if (stopped) return
  stopped = true
  alive?.gone(true)
  const page = window as unknown as { hold(text: string, button?: string): void },
    { kept: k, again } = after(before, level, LAST, started ? placeOf(world, rig) : back, Date.now())
  if (record) return
  if (!again) {
    keep({ ...k, lost: [] })
    page.hold('This device has no graphics memory left just now. Closing other tabs can help.', 'Try again')
    return
  }
  // a page in the background waits until somebody looks at it
  keep(k)
  page.hold('One moment, the city comes back.')
  const go = (): void => {
    if (!document.hidden) location.reload()
  }
  if (document.hidden) document.addEventListener('visibilitychange', go)
  else setTimeout(go, 250)
})
const view = (v: View | 'film'): void => {
  if ((v as string) === 'rocket') tell?.rocket('button')
  if (v === 'film') rig.setFilm(!rig.film)
  else rig.choose(v)
}
const whole = (): void => {
  if (rig.view === 'bird' && !rig.film) rig.back()
  else rig.whole()
}
const took = (): void => {
  event('took the wheel')
  if (rig.view === 'bird') rig.choose('bird')
  if (rig.film) rig.choose('behind')
  ui.show(null, false)
  ui.say(
    touch
      ? 'Steer with your thumbs. Drag to look round.'
      : 'Arrow keys or WASD, or press and hold the place you want to go. Drag to look round.',
    6,
  )
}
const drive = (): void => {
  const C = world.cab
  if (C.mode === DRIVE) {
    C.release()
    return
  }
  C.take()
  if ((C.mode as number) === DRIVE) took()
}
/** What the card says at a stop: one company, or in the row of the small ones the next few of them together. */
const groups = new Map<object, { from: number; to: number; list: typeof B }[]>()
const stop = (def: VisitDef, i: number): typeof B => {
  let g = groups.get(def)
  if (!g) {
    g = []
    def.show.forEach((s, k) => {
      const b = B.find(b => b.id === s.id)
      if (!b) return
      const last = g![g!.length - 1]
      if (last && b.kind === 'garage' && last.list[0].kind === 'garage') {
        last.list.push(b)
        last.to = k
      } else g!.push({ from: k, to: k, list: [b] })
    })
    groups.set(def, g)
  }
  return g.find(q => i >= q.from && i <= q.to)?.list ?? []
}
const nearby = (): string => {
  const T = world.traffic,
    x = T.X[0],
    y = T.Y[0]
  let b = '',
    d = 42
  for (const s of world.net.stops) {
    const o = world.net.off[s.lane] + Math.round(s.s / world.net.step[s.lane]),
      q = Math.hypot(world.net.X[o] - x, world.net.Y[o] - y)
    if (q < d) {
      d = q
      b = s.building
    }
  }
  return b
}
const look = (): void => {
  if (world.cab.mode !== DRIVE || rig.visit) return
  const b = nearby()
  if (b) rig.peek(b)
}
const over = (): void => {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* fine */
  }
}
/** Down to the road only when every house has all its sides. On a slow line the finished whole city waits for them, 15 s at most; the music then runs out by itself. */ const hold =
    { late: false, since: 0, skip: false },
  ready = (): boolean =>
    stage.whole ||
    (!!stage.blocks &&
      stage.blocks.layer.missing(NEARBY)[1] ===
        0) /* the way down shows the houses round the cab; the far ones come behind its back */ ||
    (hold.since > 0 && performance.now() - hold.since > 15000)
const skip = (): void => {
  if (rig.play === 'intro' && !ready() && !record) {
    hold.skip = true
    rig.clock = Math.max(rig.clock, STAND - 0.01)
    hold.late = true
    hold.since ||= performance.now()
    return
  }
  hold.skip = false
  if (rig.play === 'intro') {
    over()
    tell?.skipped()
  }
  rig.softly(() => rig.skip())
}
const goTo = (id: string, jump: boolean): void => {
  ui.show(null, false)
  if (jump) rig.there(id)
  else rig.bound(id)
}
const ui = new Ui(
  document.getElementById('ui')!,
  {
    drive,
    view,
    whole,
    skip,
    goTo,
    again: () => {
      ui.show(null, false)
      rig.softly(() => rig.start('intro'))
    },
    next: () => rig.leave(),
    sound: () => {
      if (voice.used) {
        /* the click that woke the sound */ voice.used = false
        return
      }
      const on = !(ears.on && voice.runs())
      voice.set(on)
      ears.turn(on, voice.ctx)
      ui.hear(on)
      event('sound', { on })
      try {
        localStorage.setItem(LOUD, ears.on ? '1' : '0')
      } catch {
        /* then it is asked again next time */
      }
    },
  },
  PHONE,
)
/** sound=0 in the link: no sound button */ const SOUND = link.get('sound') !== '0'
if (!SOUND) ui.mute()
const ears = new Ears(world, show, rig),
  LOUD = 'silicon-city-sound'
/** The sound belongs to the small old script of the page (index.html), which hears the first touch even while the program still loads. */
const voice = (
  window as unknown as {
    voice: {
      ctx: AudioContext | null
      off: boolean
      used: boolean
      runs(): boolean
      onrun: (() => void) | null
      set(on: boolean): void
    }
  }
).voice
/** what happens when, for the sound */ const moments = new Moments(world, show, rig)
/** visitor numbers and the small pill, both only with an address in city/stats.json */ let tell: Tell | null = null,
  pill: Pill | null = null
const meter = new Meter(document.getElementById('ui')!),
  off = new Set((link.get('off') ?? '').split(','))
stage.without(off)
if (stage.blocks && !PHONE && level < 2 && !off.has('ample')) stage.blocks.layer.ample = true
if (stage.blocks) {
  const L = stage.blocks.layer
  L.firm = off.has('follow')
  stage.settleOld = true /* chosen by eye: finer squares were too slow */
  stage.settle =
    !PHONE && !off.has('settle') /* #off=settle: every picture of the growing city drawn whole, as before */
  L.first =
    link.has('first') ||
    (() => {
      try {
        const g = stage.gl.getContext() as WebGL2RenderingContext,
          d = g.getExtension('WEBGL_debug_renderer_info')
        return /Apple/.test(String(d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)))
      } catch {
        return false
      }
    })() /* Apple's graphics take the flat values of a face from its first corner: asked for that, the browser need not rewrite the lists (M1: growth 45.5 -> 39.3 ms a picture, ride 17.8 -> 16.5). #off=first: never */
  L.last = off.has('first')
}
/** where a building is in the picture, in points of the page */ const frameOf = (
  b: (typeof B)[number],
): number[] | null => {
  const o = [1e9, 1e9, -1e9, -1e9]
  for (const [x, y] of b.outline)
    for (const z of [0, b.state === 'free' ? 5 : b.launch ? 30 : b.height]) {
      const p = spot(rig, x, y, z)
      if (!p) return null
      const u = innerWidth / 2 + p[0] * frame.h,
        v = (0.5 - p[1]) * frame.h - frame.top
      o[0] = Math.min(o[0], u)
      o[1] = Math.min(o[1], v)
      o[2] = Math.max(o[2], u)
      o[3] = Math.max(o[3], v)
    }
  return o
}
/** A click on a company or a free plot opens its card: from above, on the ride, at a stop; with the wheel in hand only while the cab hardly moves and the house is near. */
const click = (px: number, py: number, finger: boolean, steering: boolean, exact: boolean): boolean => {
  if (exact && tablet(px, py, finger)) {
    event('outside', { from: 'tablet' })
    rig.choose('behind')
    return true
  }
  const b =
    meant(rig, B, px, py, exact ? 0 : (finger ? 30 : 24) / frame.h) ?? B.find(b => b.id === stage.named(px, py)) ?? null
  if (!b) return false
  if (steering && !rig.flat) {
    const C = world.cab
    if (Math.abs(C.speed) > 4 || !b.outline.some(p => Math.hypot(p[0] - C.x, p[1] - C.y) < 55)) return false
  }
  if (rig.visit) rig.leave()
  show.click(b.id)
  ears.sound?.clicked()
  tell?.tap(b)
  ui.show(
    b,
    (world.net.map.visits ?? []).some(d => d.show.some(s => s.id === b.id)),
    frameOf(b),
  )
  return true
}
/** Is this place on the button of the screen in the cab? For a finger the whole screen counts. */
const tablet = (px: number, py: number, finger: boolean): boolean => {
  if (
    rig.play !== 'tour' ||
    rig.film ||
    rig.showing !== 'seat' ||
    rig.flying ||
    rig.visit ||
    !screen.offer ||
    screen.page !== 'map'
  )
    return false
  const [x, y, w, h] = BUTTON,
    m = finger ? 0 : 6,
    l = finger ? 0 : x - m,
    r = finger ? SIZE[0] : x + w + m,
    t = finger ? 0 : y - m,
    b = finger ? SIZE[1] : y + h + m
  let ok = true,
    was: [number, number] | null = null
  const at = (i: number, k: number): [number, number] | null => {
    const side = -((i / SIZE[0]) * 2 - 1) * SEAT.half,
      up = (1 - (k / SIZE[1]) * 2) * SEAT.tall
    return spot(rig, ...rig.aboard(SEAT.sx + up * Math.sin(SEAT.lean), side, SEAT.sz + up * Math.cos(SEAT.lean)))
  }
  for (const q of [at(l, b), at(l, t), at(r, t), at(r, b), at(l, b)]) {
    if (!q) return false
    if (was && (q[0] - was[0]) * (py - was[1]) - (q[1] - was[1]) * (px - was[0]) > 0) ok = false
    was = [q[0], q[1]]
  }
  return ok
}
let looked = 0
/** a hand over what can be clicked */ const hover = (p: [number, number] | null): void => {
  const t = performance.now()
  if (p && t - looked < 80) return
  looked = t
  const on = !!p && rig.play === 'tour' && (tablet(p[0], p[1], false) || !!meant(rig, B, p[0], p[1]))
  if (on !== pointing) {
    pointing = on
    canvas.style.cursor = on ? 'pointer' : ''
  }
}
let pointing = false
/** the visitor (or a test) has switched the soft edges off */ let plain = false
/** a screen for fingers: steering with two thumbs */ const thumbs = touch
  ? new Thumbs(document.getElementById('ui')!)
  : null
const tick = hands(
  canvas,
  world,
  rig,
  {
    click,
    view,
    whole,
    skip,
    back: () => rig.back(),
    next: () => rig.leave(),
    look,
    close: () => {
      const was = ui.asked
      ui.show(null, false)
      return was
    },
    took,
    meter: () => meter.toggle(),
    tilt: () => {
      plain = !plain
      stage.tilt.on = !plain
    },
    point: p => {
      stage.mouse.x = p ? p[0] : NaN
      stage.mouse.y = p ? p[1] : NaN
      hover(p)
    },
  },
  thumbs,
)
rig.calm = calm

// what starts
const first = back
    ? back.play === 'intro'
      ? 'intro'
      : 'tour'
    : link.has('intro')
      ? 'intro'
      : link.has('reel')
        ? 'reel'
        : link.has('tour') || calm
          ? 'tour'
          : 'intro',
  want = back ? null : link.get('view'),
  at = back ? null : link.get('at')
step('files')
rig.aspect = innerWidth / frame.h
await stage.first(first !== 'intro' && want !== 'bird' && back?.view !== 'bird', first === 'intro' && !back && !record)
step('first picture')
rig.choose('behind')
if (want === 'film') rig.setFilm(true)
else if (want && (VIEWS as readonly string[]).includes(want)) rig.choose(want as View)
if (at) {
  const i = world.net.stops.findIndex(s => s.building === at)
  if (i >= 0) {
    const S = world.net.stops[i],
      L = world.net.lines[S.lane],
      k = Math.max(0, Math.round((S.s - 16) / L.step))
    world.cab.place(L.x[k], L.y[k], null)
    for (let n = 0; n < 45; n++) world.step()
  }
}
rig.launch = (start, anew) => show.forVisit(start, anew)
rig.loaded = () => stage.blocks?.here(rig.lx, rig.ly) ?? true
const roc = show.launches[0]
if (roc) rig.rocket = (o, tall) => roc.show && (roc.view(o, tall), true)
/** at most so many dots in all: every dot of a laptop's sharp screen; on a larger one some are left out, or the picture would take most of the graphics memory */ /** a small screen held close: more dots for every point of the page than on a table, fewer in all */ const small =
    PHONE,
  /** a strong phone (iPhone: 58 pictures a second with these dots): about 85 % of its real dots each way, edges smoothed 2 x, which is sharper than 4 x with fewer dots for the same memory. One that stumbled in an opening before stays with the few dots. */ SOFT =
    'bay-phone-soft',
  strong =
    small &&
    !link.has('dots') &&
    !off.has('sharp') &&
    (devicePixelRatio >= 3 || ((navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 0) >= 6) &&
    ((): boolean => {
      try {
        return localStorage.getItem(SOFT) !== '1'
      } catch {
        return true
      }
    })() &&
    level < 3,
  DOTS = +(link.get('dots') ?? (strong ? 1.9 : small ? (level < 4 ? 0.83 : 0.6) : 5.6)) * 1e6
stage.spare = STEPS[level].kept
if (PHONE && !link.has('kept'))
  stage.above = false /* on a phone the kept squares would take 27 MB more than its share; #kept tries them */
const most = STEPS[level].dots * (small ? 1.5 : 1)
if (small) {
  stage.fine = false
  stage.share = stage.high = strong ? 1 : ABOVE[2].share
  if (strong) {
    stage.glide = 1
    if (stage.blocks) {
      stage.blocks.least = 1.5
      stage.blocks.soft = 3
    }
  }
  if (stage.blocks) stage.blocks.coarse = true
  PACE.hand = 512 * 1024
  PACE.ahead = !off.has('ahead2')
  stage.frame.fix(
    strong || level > 2 ? 2 : 4,
    stage.share,
  ) /* the buffers of a phone are no bigger than the dots it draws, from the first picture on */
}
let grown = 0
if (record) {
  stage.fine = STEPS[level].fine && !small
  stage.tilt.on = STEPS[level].tilt
}
const size = (): void => {
  grown++
  if (touch) canvas.style.height = frame.h + 'px' /* it changes together with its picture, not before */
  stage.size(
    innerWidth,
    frame.h,
    record
      ? link.has('dots')
        ? Math.sqrt(DOTS / (innerWidth * frame.h))
        : devicePixelRatio
      : Math.max(
          Math.min(1, most),
          Math.min(
            devicePixelRatio || 1,
            most,
            Math.sqrt(
              (strong
                ? Math.min(
                    2.6e6,
                    (devicePixelRatio * 0.857) ** 2 * innerWidth * frame.h,
                  ) /* 85 % of the real dots each way, however tall the page is */
                : DOTS) /
                (innerWidth * frame.h),
            ),
          ),
        ),
  )
  rig.foot = record ? 0 : ui.foot(share(rig.aspect))
}
size()
/** Turning the phone or moving the window: the new size and its picture come in the same moment, so that nothing flashes. The bar of a phone's browser that slides in or out changes only the height, in many small steps: wait until it stands. */ let sized = 0,
  wideWas = innerWidth
const resized = (): void => {
  clearTimeout(sized)
  const now = (): void => {
    wideWas = innerWidth
    size()
    if (started && !record && !stopped && (window as unknown as { ready?: boolean }).ready) picture(0)
  }
  if (touch && innerWidth === wideWas) sized = window.setTimeout(now, 180)
  else now()
}
addEventListener('resize', resized)
if (back && first === 'tour') goBack(world, rig, back)
else if (first !== 'tour') rig.start(first)
else if (!at && world.net.map.start) world.cab.park(2.4)
/** the city moves (before that the start screen stands in front, and its first picture must not play the first note) */ let going = false
WAIT.on = PHONE && first === 'intro' && !back && !record
if (!record && SOUND) {
  voice.onrun = () => {
    if (ears.on) {
      ears.sound!.on()
      ui.hear(true)
    }
  } /* also for whoever switches it on later */
  if (!voice.off) {
    ears.turn(true, voice.ctx)
    ui.hear(voice.runs())
  }
}
started = true
let skipAt = seen || back ? 0 : 2.5

/** seconds of script for the last picture: city and events, camera, building the picture */
const cost = { sim: 0, cam: 0, draw: 0 }
let was: string = rig.play
/** Lets time pass without drawing (stills, tests). */
function forward(seconds: number): void {
  for (let n = Math.round(seconds / DT); n > 0; n--) {
    const t = world.now
    world.advance(DT)
    show.step(world.now - t, rig)
    screen.step(seated(rig))
    rig.update(DT)
    sight.update(world, rig)
  }
}
function picture(dt: number): void {
  const a = performance.now()
  tick()
  const t = world.now
  world.advance(dt)
  if (world.now > t) {
    show.step(world.now - t, rig)
    screen.step(seated(rig))
  }
  const b = performance.now()
  if (going && rig.play === 'intro' && !record) {
    const before = rig.clock
    if (before < 1) {
      hold.late = hold.skip = false
      hold.since = 0
    }
    if (dt > 0 && ears.sound) rig.clock += ears.sound.lead(before + dt, dt)
    if (rig.clock + dt >= STAND && before < STAND + 0.001 && !ready()) {
      rig.clock = STAND - dt
      hold.since ||= performance.now()
      hold.late = true
    } else if (hold.skip) skip()
  }
  rig.update(dt)
  show.picture(rig)
  sight.update(world, rig)
  const c = performance.now()
  if (was === 'intro' && rig.play === 'tour') over()
  was = rig.play
  tell?.step(dt)
  const g = rig.play === 'intro' ? rig.clock : rig.play === 'reel' && rig.reel[rig.reelIndex]?.opening ? rig.reelAt : 99
  stage.draw(g, calm, dt)
  if (
    !record &&
    ui.state(
      rig.play,
      world.cab.mode === DRIVE,
      world.cab.mode === BACK,
      rig.view,
      rig.film,
      !!roc?.show && !rig.visit,
      rig.play !== 'intro' || rig.clock >= skipAt,
      rig.visit !== null,
    )
  )
    rig.foot = ui.foot(share(rig.aspect))
  if (!record) {
    const q = rig.visit
    ui.visit(q ? stop(q.def, rig.shown) : null, q?.def ?? null)
    ui.near(world.cab.mode === DRIVE && !q && rig.play === 'tour' ? nearby() !== '' : false, touch)
  }
  thumbs?.step(world.cab, rig.play === 'tour' && !rig.visit)
  moments.step()
  ears.blink = stage.lights.lit
  if (going) ears.step()
  const d = performance.now()
  cost.sim = b - a
  cost.cam = c - b
  cost.draw = d - c
}
if (record) {
  ;(window as unknown as { shut(): void }).shut()
  document.getElementById('start')!.hidden = true
  ui.hide(true)
  if (!off.has('warm')) await stage.warm()
  picture(0)
  let made = 0
  Object.assign(window, {
    frame: () => {
      picture(1 / record)
      return ++made
    },
    reelLength: rig.reelLength,
  })
} else {
  step('getting ready')
  if (!off.has('warm')) await stage.warm()
  far(0.97)
  picture(0)
  tell = new Tell(world, rig, screen, stats)
  pill = new Pill(ui.corner)
  const pace = new Pace()
  let last = 0,
    busy = false
  const poor = small || !STEPS[level].fine,
    dots = (): number => canvas.width * canvas.height,
    was0 = ((): { a: number; r: number } | null => {
      try {
        const q = JSON.parse(localStorage.getItem(FOUND) ?? 'null')
        return q &&
          Date.now() - q.t < 3e9 &&
          Math.abs(Math.log(q.d / dots())) < 0.3 &&
          q.a >= 0 &&
          q.r >= 0 &&
          q.a < ABOVE.length &&
          q.r < ROAD.length
          ? q
          : null
      } catch {
        return null
      }
    })() /* what this computer could carry the last time */
  const quality = new Quality(
      was0
        ? Math.max(poor ? 4 : 1, was0.r - 1)
        : small && !strong
          ? 5 /* a phone on its first visit begins one step lower and climbs after a few good seconds: it never starts with a stumble */
          : poor
            ? 4
            : 1 /* what was too much the last time may have been a bad moment: one step better is tried, it takes two seconds to come back */,
      was0?.a ? Math.max(poor ? 2 : 0, was0.a - 1) : poor ? 2 : 0,
      poor ? [2, 4] : [0, 0],
      !poor,
      PHONE,
    ),
    price = new Price(stage.gl.getContext() as WebGL2RenderingContext)
  let seated = false,
    had = quality.changes,
    sizes = grown,
    loads = 0,
    atStop = 0,
    scene: Scene = 1
  quality.rest(6)
  /** the best step of a phone is .85 of the canvas; a strong phone's canvas is already cut to what it holds, so its best step is all of it */ const up =
    strong ? 1 / ABOVE[2].share : 1
  const fineness = (): void => {
    const n = dots()
    stage.share = Math.min(1, quality.share(1, n) * up)
    stage.high = Math.min(1, quality.share(0, n) * up)
    /* at a company the camera hardly moves: all the dots, if the last stops had the time for them; decided in flight, when nobody sees it */ if (
      rig.flying
    )
      stage.rich = !small && atStop > 0 && atStop < 0.0125
    stage.mirrorEvery = (small ? 2 : 1) * [3, 3, 4, 4, 6, 8, 12, 12][quality.level[1]]
    stage.fine = quality.fine
    stage.hard = [420_000, 350_000, 290_000][quality.detail]
    stage.tilt.on = quality.look.soft && STEPS[level].tilt && !plain
    pace.every = quality.every
    if (quality.changes !== had) {
      had = quality.changes
      try {
        localStorage.setItem(FOUND, JSON.stringify({ a: quality.level[0], r: quality.level[1], d: n, t: Date.now() }))
      } catch {
        /* then it finds out again */
      }
    }
  }
  /** after every picture: was it on time? */ const judge = (dt: number): void => {
    const to: Scene = rig.flying ? 2 : rig.flat ? 0 : 1
    if (to !== scene) {
      scene = to
      price.fresh()
    }
    if (grown !== sizes) {
      sizes = grown
      quality.rest(3)
    }
    loads = stage.blocks?.layer.waiting ? loads + dt : 0
    if ((loads > 0 && loads < 4) || (scene === 0 && stage.above && !stage.kept?.ready)) quality.rest(0.4)
    if (rig.visit && scene === 1 && price.value) {
      const v = price.value * (1 + 0.6 * (1 / stage.frame.share ** 2 - 1))
      atStop = atStop ? atStop + (v - atStop) * 0.02 : v
    }
    if (!seated && rig.play === 'tour') {
      seated = true
      quality.afresh()
      price.fresh()
      atStop = 0
    }
    quality.step(dt, pace.beat, pace.late, price.value, scene, rig.flying || rig.ghost > 0 || stage.resting)
    fineness()
  }
  fineness()
  let slow = 0,
    eased = false
  const run = (now: number): void => {
    if (stopped) return
    requestAnimationFrame(run)
    if (busy || document.hidden /* nobody sees it */) return
    if (!last) last = now
    const dt = pace.step(now),
      gap = now - last
    if (!dt) return
    last = now
    price.begin()
    try {
      picture(dt)
    } catch (e) {
      stage.blocks?.layer.afresh()
      throw e /* seen in the console; the next picture starts from fresh lists */
    }
    price.end()
    alive?.beat(Date.now(), sign)
    if (strong && !eased && rig.play === 'intro' && rig.clock > 1 && rig.clock < 10 && !document.hidden) {
      slow = gap > 21 ? slow + gap : Math.max(0, slow - gap)
      if (slow > 900) {
        /* the one visible change: this phone does not hold so many dots */ eased = true
        quality.level[0] = Math.max(quality.level[0], 4)
        quality.level[1] = Math.max(quality.level[1], 6)
        fineness()
        try {
          localStorage.setItem(SOFT, '1')
        } catch {
          /* then it finds out again */
        }
      }
    }
    pill?.state(rig.play !== 'intro')
    if (stage.whole) tell?.beat(gap)
    meter.step(now, gap, () => ({
      calls: stage.calls,
      triangles: stage.triangles,
      script: cost.sim + cost.cam + cost.draw,
      bytes: stage.bytes(),
      loaded: stage.reals.said(),
      way:
        how.way === 'threads'
          ? `in threads, ${how.files} files`
          : `on the page, longest piece ${how.longest.toFixed(1)} ms (${how.why})`,
      dots: `${canvas.width} x ${canvas.height}`,
    }))
    if (rig.play === 'tour' && stage.whole) judge(dt)
  } // a weak computer gets fewer dots, not fewer things
  document.addEventListener('visibilitychange', () => {
    last = 0
    pace.rest()
    away(document.hidden)
    tell?.away(document.hidden)
  })
  let gone = false
  addEventListener('pagehide', () => {
    gone = true
    away(false)
    tell?.away(true)
  })
  addEventListener('pageshow', () => {
    gone = false
  })
  /** Phones throw a page away while another app is in front, and load it again when it is wanted: then it goes on at the same place. Who loads it anew or leaves gets it from the beginning. */ const away =
    (hidden: boolean): void => {
      if (stopped || !going) return
      const k = kept()
      if (hidden && !gone) keep({ place: placeOf(world, rig), step: level, lost: k?.lost ?? [] })
      else if (k?.place) keep({ ...k, place: null })
    }

  // the start screen: the city waits behind it, and what comes a little later than the first picture still belongs to the loading (2.5 s at most)
  const page = window as unknown as { offer(begin: () => void): void; shut(): void }
  if (back) {
    going = true
    page.shut()
  } else {
    const from = performance.now()
    for (
      let i = 0;
      i < 60 &&
      !stopped &&
      performance.now() - from <
        (PHONE
          ? 400 /* while files come something always waits, so this only ever ran into its end (iPhone: start after 4.1 s instead of 6.4, the growth just as even) */
          : 2500);
      i++
    ) {
      picture(0)
      await pause(40)
      if (i > 5 && !stage.blocks?.layer.waiting) break
    }
    if (stage.blocks && !stage.blocks.layer.shaped)
      for (let i = 0; i < 40 && !stopped && (i < 3 || stage.blocks.layer.standing?.busy); i++) {
        if (!document.hidden) picture(0)
        await pause(10)
      }
    /* its first list holds all that has come */ if (ears.on && rig.play === 'intro')
      await ears.sound!.prepared(
        1500,
      ) /* the sounds of the opening lie ready before it begins: whoever taps in the middle of it hears them at once */
    step(null)
    far(1)
    tell?.loaded(performance.now() / 1000, PHONE ? 'phone' : touch ? 'tablet' : 'computer', level, zone(), cameFrom(document.referrer, location.search, location.hostname))
    const begin = (): void => {
      last = 0
      going = true
      WAIT.on = false
      ears.sound?.later()
      requestAnimationFrame(run)
    }
    {
      page.offer(begin)
      void (async () => {
        /* while the visitor reads the start screen the houses get their sides, so that nothing has to come during the opening */ for (
          let i = 0;
          i < 400 && !going && !stopped && stage.blocks && (!stage.whole || stage.blocks.layer.waiting);
          i++
        ) {
          if (!document.hidden) picture(0)
          await pause(50)
        }
      })()
    }
  }
  if (back) requestAnimationFrame(run)
}
step(null)
Object.assign(window, {
  ready: true,
  city: {
    level: () => level,
    world,
    rig,
    show,
    stage,
    ui,
    screen,
    cost,
    how,
    meter,
    ears,
    moments,
    picture,
    forward,
    hit: (x: number, y: number) => pick(rig, ...frame.at(x, y))?.building ?? '',
  },
})
