import { CUTS } from './cuts.ts'
/** Who sounds like what, and where. World metres of the fixed map; the page hands over better places (roof, tank, front). All 37 companies have one; everything else is nature and city.
 *
 *  A place gets its turn when the camera is outside near it or the cab passes closely: its sound comes forward for `turn` seconds, nature steps back a little, and then it is quiet again. Never two of them at the same time. */
export interface Place {
  id: string
  x: number
  y: number
  /** the sound comes from an area this wide: inside it nothing gets louder */ r: number
  /** silent from here on, metres beyond r */ reach: number
  /** loudness in its turn */ gain: number
  /** and before and after it; 0 = silent */ soft: number
  /** seconds its turn lasts */ turn: number
  /** one endless sound */ loop?: string
  /** or single ones in its turn: seconds after its start, sound, how loud, how fast. Several lists take turns, so that no visit sounds like the last one */ says?: [
    number,
    string,
    number,
    number,
  ][][]
  /** goes on very softly with one of these now and then */ some?: string[]
  /** shortest and longest wait in seconds */ wait?: [number, number]
  /** or at fixed moments of the page time while it has its turn: t = (k + phase) * every, as the chimneys of the page count */ every?: number
  phase?: number
  tick?: string[]
  /** or exactly with a movement one sees: sound, every so many seconds of the page time, at which second of it, how loud */ when?: [
    string,
    number,
    number,
    number,
  ][]
  /** loudness when somebody looks at it from above; left out: gain */ over?: number
  /** the page shows it (option begin) and reports with play() when it happens */ event?: boolean
}
/** those that are meant to be softer than the others */ const SOFT: Record<string, number> = {
  'meta-float': 0.73,
  'meta-hop': 0.82,
  'amazon-tape': 0.82,
  'amazon-rollers': 0.91,
  'github-typing-1': 0.82,
  'github-typing-2': 0.82,
  'github-merge': 0.82,
  'ycombinator-peep': 0.73,
  'airbnb-keys': 0.73,
  'vercel-spinner': 0.73,
  'elevenlabs-mouse': 0.73,
  'elevenlabs-parrot': 0.64,
  'cognition-chalk': 0.82,
  'cognition-chalk-2': 0.82,
  'cognition-robot': 0.64,
  'discord-bubble-one': 0.82,
  'discord-bubbles': 0.82,
  'reddit-up': 0.82,
  'reddit-down': 0.82,
  'reddit-rock': 0.82,
  'figma-click': 0.73,
  'stripe-coin': 0.91,
  'stripe-till': 0.73,
  'stripe-notes': 0.82,
  'notion-tick': 0.82,
  'replit-hammer': 0.82,
  'replit-saw': 0.73,
  'doordash-scooter': 0.82,
  'doordash-doorbell': 0.82,
  'doordash-slurp': 0.82,
}
/** two of the sounds of a place in every turn, and in changing order */ const mixed = (
  ...l: string[]
): [number, string, number, number][][] =>
  l.map((n, i) => {
    const m = l[(i + 2) % l.length]
    return [
      [0.1, n, SOFT[n] ?? 1, 1],
      [0.45 + (CUTS[n]?.len ?? 1), m, 0.85 * (SOFT[m] ?? 1), 1],
    ]
  })
/** a company of the last set: sounds, loudness, how wide */ const own = (
  id: string,
  gain: number,
  r: number,
  turn: number,
  sounds: string[],
  more: Partial<Place> = {},
): Place => ({
  id,
  x: 0,
  y: 0,
  r,
  reach: r < 10 ? 44 : 58,
  gain,
  soft: 0,
  turn,
  says: mixed(...sounds.map(s => id + '-' + s)),
  ...more,
})
export const PLACES: Place[] = [
  {
    id: 'spacex',
    x: 236,
    y: -15,
    r: 40,
    reach: 160,
    gain: 0,
    soft: 0,
    turn: 0,
    event: true,
    over: 0.8,
    says: [[[0.1, 'steam', 1, 1]], [[0.1, 'steam', 0.8, 0.9]]],
  },
  own('anthropic', 1.1, 24, 3, ['brick-1', 'brick-2', 'cube']),
  own('tesla', 1.1, 20, 3, ['arm', 'plug', 'wrench']),
  own('apple', 1.1, 30, 3, ['bite', 'bonk', 'chew']),
  own('google', 1.1, 24, 3, ['stomp', 'dino', 'pin']),
  own('microsoft', 1.1, 24, 3, ['knock', 'button', 'treehouse']),
  own('meta', 1, 24, 3, ['steps', 'float', 'hop']),
  own('amazon', 1, 20, 3, ['tape', 'box', 'rollers']),
  own('github', 1.7, 14, 3, ['typing-1', 'typing-2', 'merge']),
  own('ycombinator', 1, 22, 3, ['crack', 'peep', 'knock']),
  own('airbnb', 1.3, 22, 3.4, ['keys', 'latch', 'sheet']),
  own('vercel', 1.3, 14, 3, ['sling', 'parachute', 'spinner']),
  own('elevenlabs', 1.3, 14, 3.2, ['mouse', 'roar', 'parrot'], {
    when: [
      ['elevenlabs-mouse', 12, 0.3, 0.8],
      ['elevenlabs-roar', 12, 2.7, 1.1],
      ['elevenlabs-parrot', 12, 7.4, 0.7],
    ],
  }),
  own('cognition', 0.9, 6, 3.2, ['chalk', 'robot', 'chalk-2']),
  own('discord', 0.95, 6, 3, ['bubbles', 'mic', 'bubble-one']),
  own('reddit', 0.95, 6, 3, ['up', 'down', 'rock'], {
    when: [
      ['reddit-up', 5.236, 1.31, 1],
      ['reddit-down', 5.236, 3.93, 1],
    ],
  }),
  own('figma', 1.7, 6, 3, ['brush', 'click', 'stroke'], {
    when: [
      ['figma-click', 3, 0, 0.8],
      ['figma-brush', 6, 1.1, 1.1],
    ],
  }),
  own('stripe', 0.95, 6, 3, ['coin', 'till', 'notes'], {
    when: [
      ['stripe-coin', 2.6, 0.3, 1.1],
      ['stripe-notes', 8.4, 0, 0.9],
    ],
  }),
  own('notion', 1.05, 6, 3, ['page', 'drawer', 'tick'], {
    when: [
      ['notion-drawer', 6, 0, 1.1],
      ['notion-page', 6, 1.6, 1],
      ['notion-drawer', 6, 3, 0.9],
    ],
  }),
  own('replit', 0.95, 6, 3.2, ['snore', 'hammer', 'saw'], { when: [['replit-snore', 4, 0, 1.1]] }),
  own('doordash', 0.95, 6, 3.4, ['scooter', 'doorbell', 'slurp'], {
    when: [
      ['doordash-scooter', 5, 0, 0.9],
      ['doordash-doorbell', 10, 2.7, 0.9],
    ],
  }),
  { ...own('lovable', 1.5, 6, 3, []), loop: 'lovable-heartbeat', says: undefined },
  { ...own('midjourney', 1.4, 6, 3, []), loop: 'midjourney-sailboat', says: undefined },
  { ...own('figure', 1.4, 6, 3, []), loop: 'figure-drum', says: undefined },
  { id: 'nvidia', x: -57, y: 178, r: 30, reach: 60, gain: 1.9, soft: 0.2, turn: 3, loop: 'fans' },
  {
    id: 'hugging-face',
    x: 113,
    y: 24,
    r: 28,
    reach: 70,
    gain: 1.15,
    soft: 0,
    turn: 3,
    says: [
      [
        [0.1, 'giggle1', 0.8, 1],
        [1.8, 'giggle3', 0.6, 1],
      ],
      [
        [0.1, 'giggle2', 0.8, 0.94],
        [0.95, 'giggle4', 0.7, 1],
      ],
      [
        [0.1, 'giggle3', 0.7, 1.06],
        [0.6, 'giggle1', 0.7, 1.03],
        [2.1, 'giggle2', 0.6, 1.02],
      ],
    ],
  },
  {
    id: 'openai',
    x: -102,
    y: -50,
    r: 8,
    reach: 52,
    gain: 1.1,
    soft: 0.13,
    turn: 2.8,
    says: [
      [
        [0.1, 'drip1', 0.7, 1],
        [0.95, 'drip4', 0.8, 0.95],
        [1.7, 'drip2', 0.9, 1],
        [2.3, 'drip1', 0.5, 1.1],
      ],
      [
        [0.1, 'drip2', 0.9, 0.95],
        [1.2, 'drip3', 0.6, 1],
        [1.75, 'drip4', 0.8, 1.05],
      ],
    ],
    some: ['drip1', 'drip2', 'drip3', 'drip4'],
    wait: [1.6, 4.8],
  },
  { id: 'spotify', x: -10, y: 190, r: 18, reach: 60, gain: 1.7, soft: 0, turn: 3.4, loop: 'beat' },
  {
    id: 'uber',
    x: -47,
    y: -147,
    r: 14,
    reach: 52,
    gain: 2.2,
    soft: 0,
    turn: 3,
    every: 2.4,
    phase: 0,
    tick: ['puff1', 'puff2'],
  },
  {
    id: 'xai',
    x: 110,
    y: -43,
    r: 24,
    reach: 60,
    gain: 1,
    soft: 0,
    turn: 2.6,
    event: true,
    says: [
      [
        [1.3, 'bird1', 0.8, 1.06],
        [2.9, 'bird3', 0.6, 1],
      ],
      [
        [1, 'bird2', 0.7, 1.04],
        [3.1, 'bird1', 0.7, 1],
      ],
    ],
  },
  { id: 'suno', x: -60.5, y: 278.5, r: 14, reach: 60, gain: 1.35, soft: 0, turn: 4.4, says: [[[0.05, 'band', 1, 1]]] },
  {
    id: 'cursor',
    x: -80,
    y: 290,
    r: 16,
    reach: 74,
    gain: 2.9,
    soft: 0,
    turn: 3,
    says: [
      [
        [0.1, 'crane1', 0.8, 1],
        [1.75, 'crane2', 0.5, 0.95],
      ],
      [
        [0.1, 'crane2', 0.8, 1],
        [1.6, 'crane1', 0.5, 1.04],
      ],
    ],
  },
  { id: 'duolingo', x: 72, y: 240, r: 16, reach: 60, gain: 1, soft: 0, turn: 3.4, event: true },
  { id: 'snapchat', x: -172, y: -87, r: 14, reach: 56, gain: 1, soft: 0, turn: 3.2, event: true },
  { id: 'pinterest', x: 150, y: 170, r: 16, reach: 60, gain: 1, soft: 0, turn: 2.6, event: true },
  { id: 'netflix', x: -190, y: -30, r: 18, reach: 64, gain: 1, soft: 0, turn: 2.4, event: true },
  { id: 'zoom', x: 126, y: 238, r: 14, reach: 46, gain: 0.8, soft: 0.12, turn: 3, loop: 'cat-purr', event: true },
  // building sites: always, very softly, and only near
  { id: 'theranos', x: 19, y: -141, r: 12, reach: 60, gain: 0, over: 1, soft: 0.3, turn: 0, loop: 'building-site' },
  ...[
    ['crane4', -157, -156],
    ['crane5', 142.7, -140.5],
    ['crane8', -310, -14],
  ].map(([id, x, y]) => ({
    id: id as string,
    x: x as number,
    y: y as number,
    r: 10,
    reach: 46,
    gain: 0,
    over: 0.9,
    soft: 0.22,
    turn: 0,
    loop: 'crane-motor',
  })),
  { id: 'charger', x: -27, y: 164, r: 8, reach: 26, gain: 1, soft: 0.15, turn: 2.5, loop: 'charge' },
]
/** What the page can ask for with play(name, x, y). */
export interface Event {
  sounds: string[]
  gain: number
  r: number
  reach: number
  /** 3 keeps its voice before all others */ rank: number
  /** the sound needs its time to get there */ late?: boolean
  /** a little higher or lower each time */ vary?: number
  /** belongs to this place: takes its turn, or stays small while another one has it */ of?: string
}
export const EVENTS: Record<string, Event> = {
  birds: { sounds: ['wings1'], gain: 0.95, r: 24, reach: 70, rank: 1, vary: 0.08, of: 'xai' },
  puff: { sounds: ['puff1', 'puff2'], gain: 2, r: 14, reach: 60, rank: 1, vary: 0.1, of: 'uber' },
  'door-open': { sounds: ['door-open'], gain: 0.5, r: 4, reach: 40, rank: 2 },
  'door-close': { sounds: ['door-close'], gain: 0.55, r: 4, reach: 40, rank: 2 },
  tick: { sounds: ['countdown-tick'], gain: 0.6, r: 60, reach: 260, rank: 3 },
  zero: { sounds: ['countdown-zero'], gain: 0.7, r: 60, reach: 260, rank: 3 },
  steam: { sounds: ['steam'], gain: 0.7, r: 40, reach: 130, rank: 2 },
  liftoff: { sounds: ['liftoff'], gain: 2.4, r: 50, reach: 620, rank: 3, late: true },
  burn: { sounds: ['burn'], gain: 1.5, r: 50, reach: 560, rank: 3, late: true },
  head: { sounds: ['owl-head-turn'], gain: 0.9, r: 16, reach: 50, rank: 1, vary: 0.04, of: 'duolingo' },
  hoot: { sounds: ['owl-hoot'], gain: 1.3, r: 16, reach: 80, rank: 2, of: 'duolingo' },
  owlets: { sounds: ['owlets'], gain: 1, r: 16, reach: 46, rank: 1, vary: 0.05, of: 'duolingo' },
  pop: { sounds: ['ghost-pop'], gain: 1.4, r: 14, reach: 50, rank: 1, vary: 0.06, of: 'snapchat' },
  leave: { sounds: ['call-leave'], gain: 1.2, r: 14, reach: 45, rank: 1, of: 'zoom' },
  meow: { sounds: ['cat-meow'], gain: 1.3, r: 14, reach: 50, rank: 1, vary: 0.05, of: 'zoom' },
  wobble: { sounds: ['pin-wobble'], gain: 1.3, r: 16, reach: 64, rank: 1, of: 'pinterest' },
  cards: { sounds: ['paper-cards'], gain: 1.2, r: 16, reach: 45, rank: 1, of: 'pinterest' },
  slide: { sounds: ['slide-splash'], gain: 2.1, r: 18, reach: 64, rank: 1, of: 'netflix' },
  strike: { sounds: ['wrecking-ball'], gain: 0.7, r: 14, reach: 90, rank: 1, late: true },
  rubble: { sounds: ['rubble'], gain: 0.5, r: 14, reach: 64, rank: 0 },
  plop: { sounds: ['drop-plop'], gain: 0.6, r: 12, reach: 52, rank: 1 },
  caught: { sounds: ['caught'], gain: 1.2, r: 50, reach: 320, rank: 3, late: true },
  cheer: { sounds: ['cheer'], gain: 0.8, r: 60, reach: 260, rank: 2 },
  fanfare: { sounds: ['fanfare'], gain: 0.9, r: 60, reach: 260, rank: 2 },
}
/** Moments of the launch in seconds after its start: engines at full power, back in the picture, caught (COUNT, BACK, CATCH of show/launch.ts). */
export interface Flight {
  count: number
  back: number
  caught: number
}
export const FLIGHT: Flight = { count: 4.6, back: 10.2, caught: 15.4 }
/** where in the recording of the landing the engine stops, and where in the catch the clunk is */ export const BURN = 4.55,
  CLUNK = 0.12
/** The rocket as a list: when, what, how loud, how fast. A short soft beep for each figure and a lower one at zero; the engines start before zero; the landing burn is stretched so that it ends when the arms have it. */
export function launch(f: Flight): [number, string, number, number][] {
  const burn = Math.max(0.85, Math.min(1.25, (f.caught - f.back) / BURN))
  return [
    [f.count - 3, 'tick', 0.85, 1],
    [f.count - 3, 'steam', 1, 1],
    [f.count - 2, 'tick', 0.92, 1],
    [f.count - 1, 'tick', 1, 1],
    [f.count, 'zero', 1, 1],
    [f.count - 0.75, 'liftoff', 1, 1],
    [f.caught - BURN * burn, 'burn', 1, 1 / burn],
    [f.caught - CLUNK, 'caught', 1, 1],
    [f.caught + 0.22, 'cheer', 1, 1],
    [f.caught + 0.3, 'fanfare', 1, 1],
  ]
}
/** One switch for every sound: false, and it is never heard and never fetched. The first line: nature and the cab. */
export const SWITCH: Record<string, boolean> = {
  'birds-park': true,
  'leaves-wind': true,
  'bay-water': true,
  'crickets-soft': true,
  'bird-robin-a': true,
  'bird-robin-b': true,
  'bird-blackbird-a': true,
  'bird-blackbird-b': true,
  'bird-chaffinch': true,
  'gull-far': true,
  street: true,
  /** electric motor, tyres and air, arriving, turning light, joints of the bridge */ hum: true,
  cab: true,
  chime: true,
  blinker: true,
  joint: true,
  'door-open': true,
  'door-close': true,
  'anthropic-brick-1': true,
  'anthropic-brick-2': true,
  'anthropic-cube': true,
  'tesla-arm': true,
  'tesla-plug': true,
  'tesla-wrench': true,
  'apple-bite': true,
  'apple-bonk': true,
  'apple-chew': true,
  'google-stomp': true,
  'google-dino': true,
  'google-pin': true,
  'microsoft-knock': true,
  'microsoft-button': true,
  'microsoft-treehouse': true,
  'meta-steps': true,
  'meta-float': true,
  'meta-hop': true,
  'amazon-tape': true,
  'amazon-box': true,
  'amazon-rollers': true,
  'github-typing-1': true,
  'github-typing-2': true,
  'github-merge': true,
  'ycombinator-crack': true,
  'ycombinator-peep': true,
  'ycombinator-knock': true,
  'airbnb-keys': true,
  'airbnb-latch': true,
  'airbnb-sheet': true,
  'vercel-sling': true,
  'vercel-parachute': true,
  'vercel-spinner': true,
  'elevenlabs-mouse': true,
  'elevenlabs-roar': true,
  'elevenlabs-parrot': true,
  'lovable-heartbeat': true,
  'cognition-chalk': true,
  'cognition-chalk-2': true,
  'cognition-robot': true,
  'discord-mic': true,
  'discord-bubble-one': true,
  'discord-bubbles': true,
  'reddit-up': true,
  'reddit-down': true,
  'reddit-rock': true,
  'figma-brush': true,
  'figma-stroke': true,
  'figma-click': true,
  'stripe-coin': true,
  'stripe-till': true,
  'stripe-notes': true,
  'notion-page': true,
  'notion-tick': true,
  'notion-drawer': true,
  'replit-snore': true,
  'replit-hammer': true,
  'replit-saw': true,
  'midjourney-sailboat': true,
  'doordash-scooter': true,
  'doordash-doorbell': true,
  'doordash-slurp': true,
  'figure-drum': true,
  'countdown-tick': true,
  'countdown-zero': true,
  steam: true,
  'wrecking-ball': true,
  rubble: true,
  'drop-plop': true,
  'crane-motor': true,
  'building-site': true,
  'owl-hoot': true,
  'owl-head-turn': true,
  owlets: true,
  'ghost-pop': true,
  'slide-splash': true,
  'cat-meow': true,
  'cat-purr': true,
  'pin-wobble': true,
  'paper-cards': true,
  'call-leave': true,
  'car-hoot': true,
}
export const missing = (): string[] =>
  [
    ...PLACES.flatMap(p => [
      ...(p.says?.flat().map(s => s[1]) ?? []),
      ...(p.some ?? []),
      ...(p.tick ?? []),
      ...(p.when?.map(w => w[0]) ?? []),
      ...(p.loop ? [p.loop] : []),
    ]),
    ...Object.values(EVENTS).flatMap(e => e.sounds),
  ].filter(n => !CUTS[n])
