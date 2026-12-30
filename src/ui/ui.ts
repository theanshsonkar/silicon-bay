import type { BuildingDef } from '../sim/mapformat.ts'
import type { View } from '../cam/rig.ts'
import PLOTS from '../../city/plots.json' with { type: 'json' }
import { frame, tint } from './edge.ts'
import CAB from '../../city/cab/outside.webp?inline'
import NAME from '../../city/name.json' with { type: 'json' }
/** The few buttons at the edge. Knows nothing of the simulation: it is told what to show and says what was pressed. */
export interface Wishes {
  drive(): void
  view(v: View | 'film'): void
  whole(): void
  skip(): void
  again(): void
  next(): void
  sound(): void
  goTo(id: string, jump: boolean): void
}
const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props)
  e.append(...kids)
  return e
}
/** a link to another site: in a new tab, and that one learns nothing of this page */ const out = (
  href: string,
  text: string,
  className = 'at',
): HTMLAnchorElement => el('a', { className, href, target: '_blank', rel: 'noopener noreferrer', textContent: text })
export const NAMES: [View | 'film', string, string][] = [
  ['seat', 'From the seat', '1'],
  ['behind', 'Behind the cab', '2'],
  ['wheel', 'At the wheel', '3'],
  ['drone', 'In front', '4'],
  ['bird', 'From above', '5'],
  ['street', 'Street cameras', '6'],
  ['film', 'Film', 'F'],
]
export class Ui {
  /** from the seat out behind the cab and in again, with one tap */ private swap: HTMLButtonElement
  private drive: HTMLButtonElement
  private view: HTMLButtonElement
  private whole: HTMLButtonElement
  private list: HTMLElement
  private card = el('section', { id: 'card', hidden: true })
  private hint = el('div', { id: 'say', hidden: true })
  private skip: HTMLButtonElement
  private bar: HTMLElement
  private rocket: HTMLButtonElement
  private again: HTMLButtonElement
  private about: HTMLButtonElement
  private last = ''
  private ears: HTMLButtonElement
  private timer = 0
  private wish: Wishes
  private pick: HTMLButtonElement[]
  shown = ''
  /** a phone: what is seldom needed lies behind one button with three dots */ private more: HTMLButtonElement | null =
    null
  private extra: HTMLElement | null = null
  /** top left: the sound, and beside it how many are here */ readonly corner = el('div', { id: 'corner' })
  constructor(root: HTMLElement, wish: Wishes, phone = false) {
    this.wish = wish
    const b = (text: string, f: () => void, props: Partial<HTMLButtonElement> = {}): HTMLButtonElement =>
      el('button', { type: 'button', textContent: text, onclick: f, ...props })
    this.drive = b('Take the wheel', () => wish.drive())
    this.view = b('View', () => this.open(!!this.list.hidden))
    this.view.setAttribute('aria-expanded', 'false')
    this.rocket = b('Rocket cam', () => wish.view('rocket'), { hidden: true })
    this.again = b('Watch again', () => wish.again(), { id: 'again' })
    this.about = b('Credits', () => this.credits())
    this.swap = el(
      'button',
      { type: 'button', id: 'swap', hidden: true, onclick: () => wish.view(this.swap.dataset.to as View) },
      el('img', { src: CAB, alt: '', width: 40, height: 20 }),
      el('span'),
    )
    this.whole = b('Whole city', () => wish.whole())
    this.pick = NAMES.map(([v, text, key]) => {
      const q = el(
        'button',
        {
          type: 'button',
          onclick: () => {
            wish.view(v)
            this.open(false)
            this.view.focus()
          },
        },
        text,
        el('kbd', { textContent: key }),
      )
      return q
    })
    this.list = el('div', { id: 'views', hidden: true }, ...this.pick)
    this.skip = b('Skip', () => wish.skip(), { id: 'skip', hidden: true })
    this.ears = b('', () => wish.sound(), { id: 'sound' })
    this.hear(false)
    this.bar = el(
      'div',
      { id: 'bar' },
      el('div', {}, this.drive, this.view),
      el('div', {}, this.whole, this.swap, this.rocket),
    )
    this.card.setAttribute('aria-live', 'polite')
    this.hint.setAttribute('role', 'status')
    root.append(
      this.bar,
      this.list,
      this.card,
      this.hint,
      this.skip,
      el('div', { id: 'tools' }, this.about, this.again),
      this.corner,
    )
    this.corner.append(this.ears)
    this.bar.hidden = this.about.hidden = this.again.hidden = this.ears.hidden = true // nothing can be pressed before it works
    if (phone) {
      root.classList.add('phone')
      this.more = b('', () => this.unfold(!!this.extra!.hidden), { id: 'more', hidden: true, ariaLabel: 'More' })
      this.more.innerHTML =
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'
      this.again.id = ''
      this.extra = el('div', { id: 'extra', hidden: true }, this.again, this.about)
      this.extra.addEventListener('click', () => this.unfold(false))
      root.append(this.more, this.extra)
      this.unfold(false)
      // the bars of the browser cover nothing: where they lie over the page, the edge moves up
      const v = window.visualViewport
      let low = 0
      const fit = (): void => {
        if (!v || v.scale > 1.01 || frame.on) return
        const over = Math.round(Math.max(0, root.getBoundingClientRect().bottom + low - v.offsetTop - v.height))
        if (over !== low) {
          low = over
          root.style.bottom = low + 'px'
        }
      }
      v?.addEventListener('resize', fit)
      v?.addEventListener('scroll', fit)
      fit()
      this.swipe()
    }
  }
  /** a phone: a tap on the card unfolds it, a swipe down closes it */
  private swipe(): void {
    const c = this.card
    let y = NaN,
      went = 0,
      moved = false
    const rest = (): void => {
      y = NaN
      c.style.transform = ''
    }
    c.addEventListener('pointerdown', e => {
      if (!e.isPrimary) return
      y = e.clientY
      went = 0
      moved = false
    })
    c.addEventListener('pointercancel', rest)
    c.addEventListener('pointermove', e => {
      if (Number.isNaN(y) || !e.isPrimary) return
      went = e.clientY - y
      if (Math.abs(went) > 8 && !moved) {
        moved = true
        c.setPointerCapture(e.pointerId)
      }
      if (moved) c.style.transform = `translateY(${Math.max(0, went)}px)`
    })
    c.addEventListener('pointerup', e => {
      if (Number.isNaN(y) || !e.isPrimary) return
      const far = went,
        tap = !moved && !e.defaultPrevented && !(e.target as Element).closest('button,a')
      rest()
      if (far > 40) this.show(null, false)
      else if (tap) this.longer(!c.classList.contains('all'))
    })
    c.addEventListener(
      'click',
      e => {
        if (moved) {
          e.preventDefault()
          e.stopPropagation()
          moved = false
        }
      },
      true,
    )
  }
  private longer(on: boolean): void {
    const b = this.card.querySelector('.fold')
    if (!b) return
    this.card.classList.toggle('all', on)
    b.textContent = on ? 'Less' : 'More'
    b.setAttribute('aria-expanded', String(on))
  }
  /** What stands on the card. On a phone: name, one line, the buttons in one row and the cross; the longer text unfolds. */
  private fill(title: string, tags: Node[], line: Node[], rest: Node[], first: Node | null, acts: Node[]): void {
    const x = el('button', {
      type: 'button',
      className: 'x',
      ariaLabel: 'Close',
      onclick: () => this.show(null, false),
    })
    x.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>'
    const h = el('h2', { textContent: title }),
      row = (...k: Node[]): Node[] => (k.length ? [el('div', { className: 'row' }, ...k)] : [])
    this.card.classList.remove('all', 'credits')
    if (!this.more) {
      this.card.replaceChildren(h, ...tags, ...line, ...rest, ...row(...acts, ...(first ? [first] : [])), x)
      return
    }
    this.card.replaceChildren(
      el(
        'div',
        { className: 'head' },
        el('div', { className: 'text' }, h, ...tags, ...line),
        el(
          'div',
          { className: 'side' },
          x,
          ...(rest.length
            ? [
                el('button', {
                  type: 'button',
                  className: 'fold',
                  textContent: 'More',
                  ariaExpanded: 'false',
                  onclick: () => this.longer(!this.card.classList.contains('all')),
                }),
              ]
            : []),
        ),
      ),
      ...(rest.length ? [el('div', { className: 'rest' }, ...rest)] : []),
      ...row(...acts, ...(first ? [first] : [])),
    )
  }
  private unfold(on: boolean): void {
    if (!this.more || !this.extra) return
    this.extra.hidden = !on
    this.more.setAttribute('aria-expanded', String(on))
  }
  mute(): void {
    this.ears.remove()
  }
  /** The sound button: a loudspeaker with waves, or crossed out. */
  hear(on: boolean): void {
    this.ears.setAttribute('aria-pressed', String(on))
    this.ears.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on')
    this.ears.title = on ? 'Turn sound off' : 'Turn sound on'
    this.ears.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.500 9.500z" fill="currentColor"/>${on ? '<path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/>' : '<path d="M16 9.500l5 5M21 9.500l-5 5"/>'}</svg><span>${on ? 'Sound on' : 'Sound off'}</span>`
  }
  private at: object | null = null
  private hinted = false
  /** The card at a stop, while the camera is outside: one company, or a few small ones together. The button and the space bar drive on. */
  visit(list: BuildingDef[] | null, def: object | null): void {
    if (this.reading) return
    if (!def) {
      if (this.at) {
        this.at = null
        this.card.hidden = true
        this.card.classList.remove('stop')
        this.shown = ''
      }
      return
    }
    if (this.at === list || !list?.length) return
    this.at = list
    const b = list[0],
      one = list.length === 1
    this.shown = b.id
    this.card.hidden = false
    this.card.classList.add('stop')
    this.put(null)
    const next = el(
        'button',
        { type: 'button', onclick: () => this.wish.next() },
        'Next',
        el('kbd', { textContent: 'Space' }),
      ),
      few = list.map(q =>
        el('p', { className: 'small' }, el('b', { textContent: q.name }), ' ' + (q.card?.short ?? q.card?.line ?? '')),
      )
    if (one)
      this.fill(
        b.card?.title ?? b.name,
        [],
        [el('p', { textContent: b.card?.line ?? '' })],
        b.card?.fact ? [el('p', { className: 'fact', textContent: b.card.fact })] : [],
        next,
        [],
      )
    else if (this.more)
      this.fill('Startup Street', [], [el('p', { textContent: list.map(q => q.name).join(', ') })], few, next, [])
    else this.fill('Startup Street', [], few, [], next, [])
  }
  /** At the wheel, close to a company: how to have a look at it. */
  near(on: boolean, touch: boolean): void {
    if (on === this.hinted) return
    this.hinted = on
    if (on) this.say(touch ? '' : 'V: look at the building', 4)
  }
  open(on: boolean): void {
    if (on) this.unfold(false)
    this.list.hidden = !on
    this.view.setAttribute('aria-expanded', String(on))
  }
  /** Called every picture; touches the page only when something changed. */
  state(
    play: string,
    driving: boolean,
    back: boolean,
    view: string,
    film: boolean,
    rocket: boolean,
    skip: boolean,
    stop = false,
  ): boolean {
    const k = [play, driving, back, view, film, rocket, skip, stop].join()
    if (k === this.last) return false
    this.last = k
    const free = play === 'tour'
    tint(!free || (view === 'bird' && !film))
    this.bar.hidden = !free
    if (!free) this.open(false)
    this.skip.hidden = free || !skip
    this.again.hidden = this.about.hidden = !free
    if (this.more) {
      this.more.hidden = !free
      if (!free) this.unfold(false)
    }
    this.ears.hidden = false
    if (!driving) this.hint.hidden = true
    {
      const inside = view === 'seat'
      this.swap.hidden = film || stop || (!inside && view !== 'behind')
      this.swap.dataset.to = inside ? 'behind' : 'seat'
      const t = this.swap.lastElementChild!
      t.replaceChildren(
        inside ? 'See your cab' : 'Back inside',
        ...(inside ? [el('i', { textContent: ' from outside' })] : []),
      )
      this.swap.setAttribute('aria-label', inside ? 'See your cab from outside' : 'Back inside the cab')
    }
    this.drive.textContent = driving ? 'Let it drive' : back ? 'Finding its lane' : 'Take the wheel'
    this.drive.setAttribute('aria-pressed', String(driving))
    this.whole.textContent = view === 'bird' && !film ? 'Back to cab' : 'Whole city'
    this.rocket.hidden = !rocket
    this.rocket.setAttribute('aria-pressed', String(view === 'rocket'))
    NAMES.forEach(([v], i) => this.pick[i].setAttribute('aria-pressed', String(film ? v === 'film' : v === view)))
    return true
  }
  say(text: string, seconds = 5): void {
    this.hint.textContent = text
    this.hint.hidden = !text
    clearTimeout(this.timer)
    if (text)
      this.timer = window.setTimeout(() => {
        this.hint.hidden = true
      }, seconds * 1000)
  }
  /** onTour: the cab can go there. beside: the building in the picture, in points: left, top, right, bottom; the card stands next to it where there is room */
  /** a card that the visitor asked for is open */ get asked(): boolean {
    return this.shown !== '' && !this.card.hidden
  }
  show(b: BuildingDef | null, onTour: boolean, beside: number[] | null = null): void {
    this.reading = false
    if (!b && this.at) {
      this.card.hidden = true
      this.shown = ''
      return
    }
    /* the card of a stop: closed until the next company, the visit goes on */ this.card.classList.remove('stop')
    this.at = null
    this.put(null)
    this.card.hidden = !b
    this.shown = b?.id ?? ''
    if (!b) return
    const w = this.wish,
      tags: Node[] = [],
      acts: Node[] = []
    if (b.card && !b.card.checked) tags.push(el('span', { className: 'tag open', textContent: 'to check' }))
    if (onTour)
      acts.push(
        el('button', { type: 'button', textContent: 'Drive there', onclick: () => w.goTo(b.id, false) }),
        el('button', { type: 'button', textContent: 'Be there now', onclick: () => w.goTo(b.id, true) }),
      )
    if (b.state === 'free') {
      this.plot(tags)
      this.put(beside)
      return
    }
    const web = b.card?.link
      ? el('a', {
          className: 'go',
          href: b.card.link,
          target: '_blank',
          rel: 'noopener noreferrer',
          textContent: 'Website',
        })
      : null
    this.fill(
      b.card?.title ?? b.name,
      tags,
      [el('p', { textContent: b.card?.line || 'No text yet.' })],
      b.card?.fact ? [el('p', { className: 'fact', textContent: b.card.fact })] : [],
      web,
      acts,
    )
    this.put(beside)
  }
  /** A free plot: how a startup gets there. What is not known yet (city/plots.json) is not promised. */
  private plot(tags: Node[]): void {
    this.fill(
      'Your startup here',
      tags,
      [el('p', { textContent: `This plot is free. Add your startup to ${NAME.name}.` })],
      [],
      PLOTS.github
        ? out(PLOTS.github, this.more ? 'GitHub' : 'Add it on GitHub', 'go')
        : el('span', { className: 'soon', textContent: 'Opening soon' }),
      [],
    )
  }
  /** the credits are being read: a stop on the way does not take their place */ private reading = false
  /** Who made it, and what it rests on. */
  private credits(): void {
    this.show(null, false)
    this.at = null
    this.reading = true
    this.card.classList.remove('stop')
    this.put(null)
    this.shown = 'credits'
    const p = (...k: (Node | string)[]): Node => el('p', {}, ...k),
      x = 'https://x.com/homelanderxyz'
    this.fill(
      NAME.name,
      [],
      [
        p('Made by Ansh, just for fun. Built with Claude.'),
        p(
          'X: ',
          out(x, '@homelanderxyz'),
          ' · GitHub: ',
          out('https://github.com/theanshsonkar/silicon-bay', 'theanshsonkar'),
        ),
        p("Inspired by the opening of HBO's Silicon Valley."),
        p(
          'Cab measurements by ',
          out('https://sketchfab.com/3d-models/81296685568f43b9a773cb4ebdd42c02', 'onurd'),
          ' (',
          out('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
          ') · Opening music made with ElevenLabs',
        ),
        p('Fan-made parody. Not connected to any of these companies or to HBO.'),
        p('Something here is yours and should change? ', out(x, 'Message me on X'), '.'),
      ],
      [],
      null,
      [],
    )
    this.card.classList.add('all', 'credits')
    this.card.hidden = false
  }
  /** The place of the card: beside a building without covering it, or its usual corner. */
  private put(beside: number[] | null): void {
    const c = this.card,
      s = c.style
    s.left = s.top = s.right = s.bottom = ''
    if (!beside || this.more) return
    const w = c.offsetWidth,
      h = c.offsetHeight,
      W = innerWidth,
      H = innerHeight,
      [l, t, r, b] = beside,
      y = Math.max(72, Math.min(H - h - 76, (t + b) / 2 - h / 2)),
      x = Math.max(16, Math.min(W - w - 16, (l + r) / 2 - w / 2))
    let at: [number, number] | null = null
    if (r + 14 + w < W - 16) at = [r + 14, y]
    else if (l - 14 - w > 16) at = [l - 14 - w, y]
    else if (b + 12 + h < H - 76) at = [x, b + 12]
    else if (t - 12 - h > 72) at = [x, t - 12 - h]
    if (at) {
      s.left = at[0] + 'px'
      s.top = at[1] + 'px'
      s.right = s.bottom = 'auto'
    }
  }
  /** Share of the picture height the buttons take away from the screen in the cab: none where the middle between the corners is wide enough. */
  foot(share: number): number {
    const [l, r] = Array.from(this.bar.children, q => q.getBoundingClientRect()),
      free = Math.min(innerWidth / 2 - l.right, r.left - innerWidth / 2) - 12
    return !l.width || free >= (innerWidth * share) / 2
      ? 0
      : (frame.h - frame.top - Math.min(l.top, r.top) + 6) / frame.h
  }
  hide(on: boolean): void {
    this.bar.parentElement!.hidden = on
  }
}
