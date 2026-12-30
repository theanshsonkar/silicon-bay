import config from '../city/stats.json' with { type: 'json' }
/** Visitor numbers without a library: a handful of plain events, sent in bundles. Without a key in city/stats.json nothing happens at all and nobody outside is asked. No cookies, nothing kept on the device: the number of a visit is made by chance when the page opens and forgotten with it. Whatever goes wrong stays silent. */
export type Details = Record<string, string | number | boolean>
export interface Post {
  (address: string, body: string, last: boolean): Promise<unknown>
}
export class Stats {
  private line: { event: string; timestamp: string; properties: Details }[] = []
  private open = false
  private timer = 0
  private id = ''
  private failed = 0
  private all = 0
  private key: string
  private address: string
  private post: Post
  constructor(key: string, address: string, post: Post) {
    this.key = key.trim()
    this.address = address.trim().replace(/\/+$/, '')
    this.post = post
    if (this.on)
      this.id =
        'visit-' + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))
  }
  get on(): boolean {
    return this.key !== '' && /^https:\/\//.test(this.address)
  }
  /** Notes something down. Costs nothing in the picture: it is sent later. At most 300 in one visit. */
  event = (name: string, details: Details = {}): void => {
    if (!this.on || this.failed >= 3 || this.all++ >= 300) return
    this.line.push({ event: name, timestamp: new Date().toISOString(), properties: details })
    if (this.open) this.soon()
  }
  /** From now on things may be sent: the opening is over and the page is quiet. */
  begin(): void {
    if (!this.on || this.open) return
    this.open = true
    this.soon()
  }
  private soon(): void {
    if (!this.timer && this.line.length) this.timer = setTimeout(() => this.flush(false), 12000) as unknown as number
  }
  /** last: the page is going away, what waits goes with it */
  flush(last: boolean): void {
    clearTimeout(this.timer)
    this.timer = 0
    if (!this.on || !this.line.length || (!this.open && !last) || this.failed >= 3) return
    const some = this.line
    this.line = []
    // $geoip_disable: no place is worked out from the address; $process_person_profile: nobody gets a record; $ip: the address it came from is not kept
    const body = JSON.stringify({
      api_key: this.key,
      batch: some.map(e => ({
        event: e.event,
        distinct_id: this.id,
        timestamp: e.timestamp,
        properties: { ...e.properties, $process_person_profile: false, $geoip_disable: true, $ip: '0.0.0.0' },
      })),
    })
    try {
      this.post(this.address + '/batch/', body, last).then(
        () => {
          this.failed = 0
        },
        () => {
          this.failed++
        },
      )
    } catch {
      this.failed++
    }
  }
}
/** Sent as plain text, which PostHog reads as well: for JSON the browser would first ask the other side for permission, and a page that is just closing has no time for the answer. */
const post: Post = async (address, body, last) => {
  // browsers whose fetch does not outlive the page
  if (last && !('keepalive' in Request.prototype)) {
    navigator.sendBeacon?.(address, body)
    return
  }
  const r = await fetch(address, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body,
    keepalive: last && body.length < 60000,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    priority: 'low',
  } as RequestInit)
  if (!r.ok) throw new Error(String(r.status))
}
/** Copies of this project on other addresses, and the test server, are not counted. */
const real = typeof location !== 'undefined' && location.hostname === config.site
export const stats = new Stats(real ? config.key : '', config.address, post),
  event = stats.event
/** Which part of the world, as far as the clock of the device tells it: a time zone, never a place. */
export function zone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

const SITES: [string, RegExp][] = [
  ['X', /(^|\.)(t\.co|x\.com|twitter\.com)$|^com\.twitter\./],
  ['Reddit', /(^|\.)(reddit\.com|redd\.it)$|^com\.reddit\./],
  ['Hacker News', /^news\.ycombinator\.com$/],
  ['GitHub', /(^|\.)github\.com$/],
  ['Google', /(^|\.)google\.[a-z.]+$/],
  ['YouTube', /(^|\.)(youtube\.com|youtu\.be)$/],
  ['LinkedIn', /(^|\.)(linkedin\.com|lnkd\.in)$/],
]
/** From which site somebody came: its name only, never the page there. A link may say it itself (?from=reddit), because many apps keep it silent. */
export function cameFrom(referrer: string, search = '', own = ''): string {
  const said = new URLSearchParams(search).get('from')?.toLowerCase() ?? ''
  if (/^[a-z0-9-]{1,20}$/.test(said)) return SITES.find(s => s[0].toLowerCase() === said)?.[0] ?? said
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '')
    if (!host || host === own) return 'direct'
    return SITES.find(s => s[1].test(host))?.[0] ?? host.slice(0, 60)
  } catch {
    return 'direct'
  }
}

/** What a counter answers: a number, or something with a number called now, online, count or value. Anything else is no answer. */
export function people(text: string): number | null {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return null
  }
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    v = ['now', 'online', 'count', 'value'].map(k => o[k]).find(x => typeof x === 'number')
  }
  return typeof v === 'number' && Number.isFinite(v) && v >= 1 && v < 1e7 ? Math.floor(v) : null
}
/** The small pill with a green dot and the number of people here now. It stands there only as long as somebody answers with a real number. */
export class Pill {
  private box: HTMLElement
  private text = document.createElement('span')
  private address = config.counter.trim()
  private timer = 0
  private at = 0
  private missed = 0
  private open = false
  private now: number | null = null
  constructor(beside: HTMLElement) {
    this.box = Object.assign(document.createElement('p'), { id: 'here', hidden: true })
    const dot = document.createElement('i')
    dot.setAttribute('aria-hidden', 'true')
    this.box.append(dot, this.text)
    if (this.address) beside.append(this.box)
  }
  /** free: the opening is over */
  state(free: boolean): void {
    if (!this.address || free === this.open) return
    this.open = free
    this.show()
    if (free) this.ask()
  }
  private show(): void {
    const on = this.open && this.now !== null
    if (on) {
      this.text.textContent = this.now!.toLocaleString('en-US')
      this.box.title = `${this.text.textContent} ${this.now === 1 ? 'person' : 'people'} here now`
      this.box.setAttribute('role', 'img')
      this.box.setAttribute('aria-label', this.box.title)
    }
    this.box.hidden = !on
    document.documentElement.classList.toggle('here', on)
  }
  private ask = (): void => {
    clearTimeout(this.timer)
    if (!this.open) return
    const every = Math.max(10, config.every || 30) * 1000,
      wait = this.at + every - Date.now()
    this.timer = setTimeout(this.ask, wait > 500 ? wait : every) as unknown as number
    if (document.hidden || wait > 500) return
    this.at = Date.now()
    const no = (): void => {
      if (++this.missed > 2) {
        this.now = null
        this.show()
      }
    }
    fetch(this.address, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
      .then(r => (r.ok ? r.text() : ''))
      .then(t => {
        const n = people(t)
        if (n === null) {
          no()
          return
        }
        this.missed = 0
        this.now = n
        this.show()
      })
      .catch(no)
  }
}
