import type { Cab } from '../sim/cab.ts'
import { DRIVE } from '../sim/cab.ts'
/** Steering with two thumbs: on the left a bar whose knob goes with the thumb, on the right brake (and backwards) and forward. Only on screens without mouse, only while the visitor steers. The rest of the picture still turns the view. */
export class Thumbs {
  /** -1 = right .. 1 = left, as the cab counts */ steer = 0
  gas = 0
  on = false
  private root = document.createElement('div')
  private bar = document.createElement('div')
  private knob = document.createElement('i')
  private go: HTMLElement
  private stop: HTMLElement
  private finger = -1
  private was = ''
  constructor(parent: HTMLElement) {
    const { root, bar, knob } = this,
      arrow = (turn: number): string =>
        `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:rotate(${turn}deg)"><path d="M5 14.500l7-7 7 7"/></svg>`
    const pedal = (name: string, turn: number, way: number): HTMLElement => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'pedal'
      b.setAttribute('aria-label', name)
      b.innerHTML = arrow(turn)
      const f =
        (on: boolean) =>
        (e: PointerEvent): void => {
          e.preventDefault()
          if (on)
            try {
              b.setPointerCapture(e.pointerId)
            } catch {
              /* a finger already gone */
            }
          b.classList.toggle('down', on)
          if (on) this.gas = way
          else if (this.gas === way) this.gas = 0
        }
      b.addEventListener('pointerdown', f(true))
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(n, f(false))
      return b
    }
    root.id = 'thumbs'
    root.hidden = true
    bar.id = 'steer'
    bar.setAttribute('role', 'slider')
    bar.setAttribute('aria-label', 'Steer')
    bar.setAttribute('aria-valuemin', '-100')
    bar.setAttribute('aria-valuemax', '100')
    bar.setAttribute('aria-valuenow', '0')
    bar.innerHTML = arrow(-90) + arrow(90)
    bar.append(knob)
    const at = (e: PointerEvent): void => {
      const r = bar.getBoundingClientRect(),
        way = r.width / 2 - 34,
        x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / way))
      this.steer = -Math.sign(x) * Math.abs(x) ** 1.35 /* fine near the middle */
      knob.style.transform = `translateX(${(x * way).toFixed(1)}px)`
    }
    bar.addEventListener('pointerdown', e => {
      e.preventDefault()
      if (this.finger >= 0) return
      this.finger = e.pointerId
      try {
        bar.setPointerCapture(e.pointerId)
      } catch {
        /* a finger already gone */
      }
      knob.style.transition = 'none'
      at(e)
    })
    bar.addEventListener('pointermove', e => {
      if (e.pointerId === this.finger) at(e)
    })
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      bar.addEventListener(n, e => {
        if (e.pointerId === this.finger) this.loose()
      })
    this.stop = pedal('Brake and backwards', 180, -1)
    this.go = pedal('Forward', 0, 1)
    const right = document.createElement('div')
    right.append(this.stop, this.go)
    root.append(bar, right)
    root.addEventListener('contextmenu', e => e.preventDefault())
    parent.append(root)
    addEventListener('blur', () => this.loose(true))
  }
  private loose(all = false): void {
    this.finger = -1
    this.steer = 0
    this.knob.style.transition = ''
    this.knob.style.transform = ''
    if (all) {
      this.gas = 0
      this.go.classList.remove('down')
      this.stop.classList.remove('down')
    }
  }
  /** every picture; free: the visitor steers and no stop is shown */
  step(C: Cab, free: boolean): void {
    const on = free && C.mode === DRIVE
    if (on !== this.on) {
      this.on = on
      this.root.hidden = !on
      if (!on) this.loose(true)
    }
    if (!on) return
    const v = String(Math.round(-this.steer * 100))
    if (v !== this.was) {
      this.was = v
      this.bar.setAttribute('aria-valuenow', v)
    }
  }
}
