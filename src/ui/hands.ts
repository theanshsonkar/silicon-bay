import { frame } from './edge.ts'
import type { World } from '../sim/world.ts'
import type { Rig, View } from '../cam/rig.ts'
import { DRIVE } from '../sim/cab.ts'
import { pick } from '../cam/pick.ts'
/** What a wheel event means. A trackpad sends many small steps: two fingers sliding give both directions, a pinch comes with ctrlKey. A mouse wheel gives few big steps, up and down only. */
export interface WheelLike {
  deltaX: number
  deltaY: number
  deltaMode: number
  ctrlKey: boolean
  metaKey?: boolean
  shiftKey?: boolean
  timeStamp: number
  wheelDeltaY?: number
}
export class Wheel {
  private kind: 'wheel' | 'slide' = 'slide'
  private last = -1e9
  /** 'slide': x, y in picture points, the page's way (content goes against it); 'zoom': f = factor for the picture height (below 1 = nearer) */
  readonly out = { zoom: false, x: 0, y: 0, f: 1 }
  read(e: WheelLike): Wheel['out'] {
    const o = this.out,
      u = e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 400 : 1,
      x = e.deltaX * u,
      y = e.deltaY * u,
      fresh = e.timeStamp - this.last > 180
    this.last = e.timeStamp
    o.x = o.y = 0
    o.f = 1
    o.zoom = true
    if (e.ctrlKey || e.metaKey) {
      const notch = Math.abs(y) >= 60
      o.f = Math.exp(notch ? Math.sign(y) * 0.45 : Math.max(-40, Math.min(40, y)) * 0.0125)
      return o
    } // a pinch: the picture grows with the fingers, a little stronger
    const w = e.wheelDeltaY,
      a = Math.abs(y),
      sure =
        e.deltaMode !== 0 ||
        (x === 0 &&
          a > 0 &&
          (Math.abs(a / 4.000244140625 - Math.round(a / 4.000244140625)) < 1e-7 ||
            (!!w && Math.abs(w) % 120 === 0 && Math.abs(Math.abs(w) - 3 * a) > 0.01)))
    if (sure) this.kind = 'wheel'
    else if (x !== 0) this.kind = 'slide'
    else if (fresh) this.kind = a >= 50 && !e.shiftKey ? 'wheel' : 'slide'
    if (this.kind === 'wheel') {
      o.f = Math.exp(Math.sign(y) * Math.max(0.16, Math.min(110, a) * 0.0045))
      if (!y) o.f = 1
      return o
    }
    o.zoom = false
    o.x = x
    o.y = y
    return o
  }
}
/** Keys, mouse, trackpad and touch. Dragging looks round in every view and moves the map from above; wheel and pinch zoom. While the visitor steers: arrow keys or WASD, or press a place on the ground and hold it to drive there. */
export function hands(
  c: HTMLCanvasElement,
  w: World,
  r: Rig,
  on: {
    /** a short click or tap there; steering: the visitor holds the wheel; exact: only what is really there, not what is beside it. true: something was there */ click(
      px: number,
      py: number,
      finger: boolean,
      steering: boolean,
      exact: boolean,
    ): boolean
    view(v: View | 'film'): void
    whole(): void
    skip(): void
    back(): void
    next(): void
    look(): void
    /** true: a card was open */ close(): boolean | void
    took(): void
    meter(): void
    tilt(): void
    /** where the mouse is, or null */ point?(p: [number, number] | null): void
  },
  thumbs: { steer: number; gas: number } | null = null,
): () => void {
  const down = new Set<string>(),
    C = w.cab,
    at = (e: { clientX: number; clientY: number }): [number, number] => frame.at(e.clientX, e.clientY),
    touch = new Map<number, [number, number]>(),
    wheel = new Wheel()
  let moved = 0,
    from: [number, number] = [0, 0],
    away = 0,
    several = false,
    last = 0,
    began = 0,
    wide = 0,
    hold: [number, number] | null = null,
    driving = false,
    mid: [number, number] = [0, 0],
    span = 0
  const KEYS: Record<string, string> = {
    ArrowUp: 'g',
    KeyW: 'g',
    ArrowDown: 'b',
    KeyS: 'b',
    ArrowLeft: 'l',
    KeyA: 'l',
    ArrowRight: 'r',
    KeyD: 'r',
    Space: 'b',
  }
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const button = (e.target as HTMLElement).closest?.('button,a')
    if (button && (e.code === 'Space' || e.code === 'Enter')) return
    const k = KEYS[e.code]
    if (e.code === 'KeyP') {
      on.meter()
      return
    }
    if (e.code === 'KeyT') {
      on.tilt()
      return
    }
    if (r.visit && r.play === 'tour') {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape' || (k && C.mode === DRIVE)) {
        on.next()
        e.preventDefault()
        return
      }
    }
    if (e.code === 'KeyV') {
      on.look()
      return
    }
    if (r.play !== 'tour') {
      if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') {
        on.skip()
        e.preventDefault()
      }
      return
    }
    if (k) {
      e.preventDefault()
      if (e.code === 'Space' && C.mode !== DRIVE) return
      if (C.mode !== DRIVE) {
        C.take()
        if ((C.mode as number) === DRIVE) on.took()
      }
      down.add(k)
      return
    }
    if (e.code === 'Escape') {
      if (on.close()) {
        /* only the card */
      } else if (C.mode === DRIVE) C.release()
      else if (r.view === 'bird' && !r.film) on.back()
    } else if (/^Digit[1-6]$/.test(e.code))
      on.view((['seat', 'behind', 'wheel', 'drone', 'bird', 'street'] as const)[+e.code[5] - 1])
    else if (e.code === 'KeyF') on.view('film')
    else if (e.code === 'KeyR') on.view('rocket')
    else if (e.code === 'KeyM') on.whole()
  })
  addEventListener('keyup', e => {
    const k = KEYS[e.code]
    if (k) down.delete(k)
  })
  addEventListener('blur', () => {
    down.clear()
    hold = null
  })
  /** one movement of the hand in shares of the picture height, right and up */
  const go = (dx: number, dy: number, dt: number): void => {
    if (r.play !== 'tour') return
    if (r.showing === 'bird') {
      if (!r.film) r.drag(dx, dy, dt)
    } else r.look(dx * 2.2, dy * 1.5)
  }
  const closer = (f: number, x: number, y: number): void => {
    if (r.play !== 'tour') return
    if (r.showing === 'bird') {
      if (!r.film) r.zoom(f, x, y)
    } else r.closer(f)
  }
  c.addEventListener('pointerdown', e => {
    c.setPointerCapture(e.pointerId)
    touch.set(e.pointerId, at(e))
    if (touch.size === 1) {
      moved = away = 0
      several = false
      from = at(e)
      began = e.timeStamp
      hold = at(e)
      driving = false
    } else {
      hold = null
      driving = false
      several = true
      moved = 1
      wide = 0
    }
    last = e.timeStamp
    r.hold(true)
  })
  c.addEventListener('pointerleave', () => on.point?.(null))
  c.addEventListener('pointermove', e => {
    if (!touch.size) on.point?.(e.pointerType === 'touch' ? null : at(e)) // while it drags nothing is looked for under it
    const p = touch.get(e.pointerId)
    if (!p) return
    const q = at(e),
      dx = q[0] - p[0],
      dy = q[1] - p[1]
    touch.set(e.pointerId, q)
    const dt = Math.max(0.001, (e.timeStamp - last) / 1000)
    if (touch.size === 2) {
      const [a, b] = [...touch.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]),
        x = (a[0] + b[0]) / 2,
        y = (a[1] + b[1]) / 2
      if (wide > 0) {
        go(x - mid[0], y - mid[1], 0)
        closer(wide / Math.max(0.01, d), x, y)
      }
      wide = d
      mid = [x, y]
      return
    }
    away = Math.max(away, Math.hypot(q[0] - from[0], q[1] - from[1]))
    const was = moved
    moved += Math.hypot(dx, dy)
    if (driving) {
      hold = q
      return
    }
    if (moved < 0.008) return
    last = e.timeStamp
    hold = null
    const k = was < 0.008 ? moved / Math.max(1e-6, Math.hypot(dx, dy)) : 1
    go(dx * k, dy * k, dt) // the first little bit is not lost
  })
  const up = (e: PointerEvent): void => {
    if (!touch.delete(e.pointerId)) return
    if (touch.size) {
      wide = 0
      return
    }
    r.hold(false)
    hold = null
    const steered = driving
    driving = false
    C.aiming = false
    if (e.timeStamp - last > 70) r.bird.vx = r.bird.vy = 0
    /* a trackpad and a finger always move a little while they click: that is no drag */ if (
      e.type === 'pointerup' &&
      !several &&
      !steered &&
      !e.defaultPrevented /* the touch that only wakes the sound */ &&
      r.play === 'tour' &&
      away * frame.h < (e.pointerType === 'mouse' ? 12 : 16) &&
      e.timeStamp - began < (C.mode === DRIVE ? 320 : 700)
    ) {
      const steering = C.mode === DRIVE
      r.bird.vx = r.bird.vy = 0
      const f = e.pointerType !== 'mouse',
        cab = (d: number): boolean => !steering && r.view === 'bird' && !r.film && r.onCab(...at(e), d / frame.h)
      /* the cab itself, then a house, then beside the cab, then beside a house */ if (cab(7)) on.back()
      else if (on.click(...from, f, steering, true)) return
      else if (cab(18)) on.back()
      else if (!on.click(...from, f, steering, false)) on.close()
    }
  }
  c.addEventListener('pointerup', up)
  c.addEventListener('pointercancel', up)
  c.addEventListener('contextmenu', e => e.preventDefault())
  c.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      if (span) return
      const o = wheel.read(e as unknown as WheelLike)
      if (o.zoom) closer(o.f, ...at(e))
      else go(-o.x / frame.h, o.y / frame.h, 0)
    },
    { passive: false },
  ) // the system lets the slide run out by itself
  // Safari tells of a pinch in its own way, and would otherwise enlarge the whole page
  const pinch = (e: Event): void => {
    e.preventDefault()
    const g = e as Event & { scale: number; clientX: number; clientY: number }
    if (e.type === 'gesturestart') span = 1
    else if (e.type === 'gesturechange' && !touch.size && span) {
      closer((span / Math.max(0.05, g.scale)) ** 1.25, ...at(g))
      span = g.scale
    } else if (e.type === 'gestureend') span = 0
  }
  for (const n of ['gesturestart', 'gesturechange', 'gestureend'])
    document.addEventListener(n, pinch, { passive: false })
  addEventListener(
    'wheel',
    e => {
      if (e.ctrlKey) e.preventDefault()
    },
    { passive: false },
  )
  return () => {
    // every picture
    if (C.mode !== DRIVE) return
    let g = (down.has('g') ? 1 : 0) - (down.has('b') ? 1 : 0),
      s = (down.has('l') ? 1 : 0) - (down.has('r') ? 1 : 0) || (thumbs?.steer ?? 0)
    g ||= thumbs?.gas ?? 0
    C.gas = g
    C.steer = s
    if (g || s) C.idle = 0
    if (hold && !driving && moved < 0.008 && performance.now() - began > 220) driving = true // pressed and held still: drive there; moved at once: look round
    if (hold && driving && !g && !s) {
      const h = pick(r, hold[0], hold[1])
      if (h) {
        C.aiming = true
        C.aimX = h.x
        C.aimY = h.y
        C.idle = 0
      }
    } else C.aiming = false
  }
}
