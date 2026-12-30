import type { Model } from './model.ts'
import { clamp } from '../sim/geom.ts'
/** What moves at some of the companies. Every part stands at its rest place when nothing is said about it here, so none is ever missing. t: seconds; hello: 1 while the cab is near; poke: seconds since somebody clicked on it; way: direction to the cab as the house sees it, 0 = straight out of its front, plus = to its right. */
type Turn = (m: Model, name: string, x: number, y: number, z: number, up?: number) => void
const { sin, cos, abs, max, min, PI } = Math,
  soft = (u: number): number => {
    const k = clamp(u, 0, 1)
    return k * k * (3 - 2 * k)
  }
/** grows quickly a little beyond its size and settles */ const pop = (u: number): number =>
  u <= 0 ? 0 : u >= 1 ? 1 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2
/** there from a to b of a round, with a quick start and end */ const span = (
  v: number,
  a: number,
  b: number,
): number => max(0.001, min(pop((v - a) / 0.45), 1 - soft((v - b) / 0.3)))
const SLIDE = [
    ['live_netflix_slider_1', 0, 16],
    ['live_netflix_slider_2', 0.37, 10.5],
    ['live_netflix_slider_3', 0.7, 6.8],
  ] as const,
  WAVES = ['live_wave_1', 'live_wave_2', 'live_wave_3']
/** the cards under the pin and how high they hang */ const CARDS = [
  ['live_pinterest_card_1', 10.27],
  ['live_pinterest_card_2', 9.77],
  ['live_pinterest_card_3', 8.52],
  ['live_pinterest_card_4', 8.47],
  ['live_pinterest_card_5', 8.69],
] as const
export const STIRS = new Set([
  'meta',
  'amazon',
  'netflix',
  'elevenlabs',
  'lovable',
  'stripe',
  'reddit',
  'notion',
  'suno',
  'discord',
  'doordash',
  'cognition',
  'figma',
  'replit',
  'midjourney',
  'figure',
  'crane4',
  'crane5',
  'crane8',
  'theranos',
  'duolingo',
  'snapchat',
  'zoom',
  'pinterest',
])
export function stir(id: string, m: Model, t: number, hello: number, turn: Turn, poke = 1e9, way = 0): void {
  const part = (n: string): ReturnType<Model['parts']['get']> => m.parts.get(n),
    size = (n: string, k: number): void => {
      turn(m, n, 0, 0, 0)
      part(n)?.scale.multiplyScalar(max(0.001, k))
    },
    shift = (n: string, x: number, y = 0, z = 0): void => {
      turn(m, n, 0, 0, 0)
      const o = part(n)
      if (o) {
        o.position.x += x
        o.position.y += y
        o.position.z += z
      }
    }
  const tall = (n: string, k: number): void => {
    const q = part(n)
    if (q) q.scale.z *= k
  }
  switch (id) {
    // the avatar floats and waves, its legs are still on the lawn and kick, one stands alone and hops for joy when somebody comes, the thumb sways, the small muse on the roof rocks from side to side
    case 'meta': {
      const up = 0.3 * sin(t * 0.9)
      turn(m, 'live_avatar', 0, 0, 0.05 * sin(t * 0.4), up)
      turn(m, 'live_arm', 0, 0.16 * sin(t * 1.4) + hello * 0.22 * sin(t * 4.6), 0, up)
      turn(m, 'live_leg_l', 0.3 * max(0, sin(t * 1.9)), 0, 0)
      turn(m, 'live_leg_r', 0.3 * max(0, -sin(t * 1.9)), 0, 0)
      turn(m, 'live_lonely', 0, 0, 0.5 * sin(t * 0.5), 0.12 * abs(sin(t * 2.4)) * (0.35 + 0.65 * hello))
      turn(m, 'live_thumb', 0, 0.05 * sin(t * 1.1), 0)
      turn(m, 'live_muse', 0, 0.061 * sin(t * 2.5), 0.05 * sin(t * 0.7))
      break
    }
    case 'amazon': {
      turn(m, 'live_amazon_drone_tub', 0.03 * sin(t * 1.1), 0.05 * sin(t * 0.8), 0, 0.18 * sin(t * 1.3))
      turn(m, 'live_amazon_drone_box', 0.05 * sin(t * 0.7), 0.05 * cos(t * 0.7), 0, 0.12 * sin(t * 1.7))
      const b = part('live_amazon_drone_box')
      if (b) {
        b.position.x += 1.1 * cos(t * 0.7)
        b.position.y += 1.1 * sin(t * 0.7)
      }
      turn(m, 'live_amazon_drone_plant', 0.04 * sin(t * 1.5 + 1), 0, 0.1 * sin(t * 0.5), 0.2 * sin(t * 1.1 + 2))
      const u = t % 4.4
      turn(m, 'live_amazon_dog', 0, 0, 0, u < 1.8 ? 0.34 * abs(sin((u / 0.6) * PI)) : 0)
      break
    }
    // the skeleton nods off and starts up again, the key is carried on step by step, three slide down the slope
    case 'netflix': {
      const u = t % 7.5,
        nod = u < 5 ? soft(u / 5) : 1 - pop((u - 5) / 0.5)
      turn(m, 'live_netflix_skull', 0.28 * nod, 0, 0.06 * sin(t * 0.6) * (1 - nod))
      turn(m, 'live_netflix_remote_arm', -0.1 * max(0, sin(t * 0.84)) ** 3, 0, 0)
      const k = t % 26,
        n =
          k < 12
            ? Math.floor(k) + soft((k % 1) / 0.55)
            : k < 13
              ? 12
              : k < 25
                ? 12 - Math.floor(k - 13) - soft(((k - 13) % 1) / 0.55)
                : 0
      turn(m, 'live_netflix_key', 0, 0, 0, 0.05 * abs(sin(PI * clamp((k % 1) / 0.55, 0, 1))))
      part('live_netflix_key')?.translateX(0.16 * n - 0.96)
      for (const [name, late, way] of SLIDE) {
        const v = (t / 9 + late) % 1,
          s = v * v * way
        shift(name, 0.59 * s, 0, -0.81 * s)
        part(name)?.scale.multiplyScalar(clamp(min(v * 9, (1 - v) * 9), 0.001, 1))
      }
      turn(m, 'live_netflix_castle', 0.012 * sin(t * 0.8), 0.018 * sin(t * 1.1), 0)
      turn(m, 'live_netflix_king', 0, 0, 0.7 * sin(t * 0.35))
      break
    }
    // the mouse squeaks into the microphone, a roar comes out at the other end and blows the hat off; the parrot has learnt to say hello
    case 'elevenlabs': {
      const v = t % 12
      turn(m, 'live_mouse', 0, 0, 0, v < 1.2 ? 0.14 * abs(sin((v / 0.4) * PI)) : 0)
      size('live_squeak', span(v, 0.3, 11.2))
      const r = v > 2.8 && v < 5.8 ? 0.05 * sin(t * 31) * (1 - (v - 2.8) / 3) : 0
      size('live_roar', span(v, 2.6, 11.4) * (1 + r))
      for (let i = 0; i < 3; i++) {
        const w = v - 2.8 - i * 0.35,
          k = v < 2.6 ? 1 - soft((v - 2.2) / 0.3) : w < 0 ? 0 : w > 4.2 ? 1 : 0.35 + 0.65 * soft((w % 1.4) / 1.1)
        size(WAVES[i], k)
      }
      const h = v - 3,
        hat = h > 0 && h < 1.5 ? 1.5 * sin((h / 1.5) * PI) : 0
      turn(m, 'live_hat', 0.25 * hat * sin(t * 6), 0.2 * hat, 0, hat)
      turn(m, 'live_parrot', 0, 0.06 * sin(t * 1.3), 0.35 * sin(t * 0.7), 0.05 * abs(sin(t * 2.6)))
      size('live_hello', span((t + 5) % 12, 0.4, 10.8))
      break
    }
    case 'lovable': {
      const b = t % 1.2,
        k = b < 0.16 ? sin((b / 0.16) * PI) : b > 0.28 && b < 0.46 ? 0.7 * sin(((b - 0.28) / 0.18) * PI) : 0
      size('live_lovable_heart', 1 + 0.06 * k)
      const u = t % 5
      shift('live_lovable_houses', 0.45 * (u < 0.5 ? soft(u / 0.5) : u < 3 ? 1 : 1 - soft((u - 3) / 1.5)))
      break
    }
    case 'stripe': {
      const u = t % 4.2
      turn(m, 'live_stripe_notes', 0, 0, 0)
      part('live_stripe_notes')?.translateY(-0.35 * (u < 2.4 ? soft(u / 1.8) : 1 - soft((u - 2.4) / 0.5)))
      const v = t % 2.6
      turn(m, 'live_stripe_coin', 0, 0, 0, v < 0.32 ? -0.5 * (v / 0.32) ** 2 : -0.5 * (1 - soft((v - 1.6) / 0.9)))
      break
    }
    case 'reddit':
      turn(m, 'live_reddit_seesaw', 0, 0.12 * sin(t * 1.2), 0)
      break
    case 'notion': {
      const u = t % 6
      shift('live_notion_room', 0.3 * (u < 0.8 ? soft(u / 0.8) : u < 3 ? 1 : 1 - soft((u - 3) / 0.8)))
      break
    }
    case 'suno': {
      const u = (t * 100) / 60,
        beat = max(0, cos(2 * PI * u)) ** 6
      turn(m, 'live_suno_drummer', 0.105 * sin(PI * u), 0, 0)
      turn(m, 'live_suno_speakers', 0, 0, 0)
      part('live_suno_speakers')?.translateY(-0.1 * beat)
      break
    }
    case 'discord':
      turn(m, 'live_discord_bubbles', 0, 0, 0, 0.15 * sin(t * 1.3))
      turn(m, 'live_discord_mute', 0, 0.07 * sin(t * 1.7), 0)
      break
    case 'doordash': {
      const u = t % 5
      turn(m, 'live_doordash_scooters', 0, 0, 0)
      part('live_doordash_scooters')?.translateX(
        0.5 * (u < 0.6 ? soft(u / 0.6) : u < 2.5 ? 1 : 1 - soft((u - 2.5) / 1.2)),
      )
      turn(m, 'live_doordash_flap', 0.07 * sin(t * 2.1), 0, 0)
      break
    }
    case 'cognition': {
      turn(m, 'live_cognition_robot', 0.052 * sin(t * 2.2), 0, 0)
      const c = part('live_cognition_cursor')
      if (c) c.visible = t % 1.06 < 0.66
      break
    }
    case 'figma':
      size('live_figma_pointers', 1 + 0.03 * sin(t * 2.4))
      turn(m, 'live_figma_button', 0, 0, t % 3 < 0.5 ? 0.02 * sin(t * 44) : 0)
      break
    case 'replit': {
      turn(m, 'live_replit_robot', 0, 0, 0, 0.06 * sin(t * 1.1))
      const u = t % 4
      turn(m, 'live_replit_zzz', 0, 0, 0.1 * sin(t * 1.6), (0.7 * u) / 4)
      part('live_replit_zzz')?.scale.multiplyScalar(clamp(min(0.35 + u * 0.8, (4 - u) * 3), 0.001, 1))
      break
    }
    case 'midjourney':
      turn(m, 'live_midjourney_boat', 0.03 * sin(t * 0.9), 0.087 * sin(t * 1.2), 0, 0.04 * sin(t * 1.5))
      break
    case 'figure':
      turn(m, 'live_figure_drum', 0, t * 1.3, 0)
      turn(m, 'live_figure_robot', 0.05 * max(0, sin(t * 1.5)), 0, 0)
      break
    // the owl keeps an eye on the cab, 70 degrees to each side; a click: once all the way round. Its young hop, the teacher nods, the eyes behind the slot wander
    case 'duolingo': {
      const a = clamp(way + 0.244, -1.22, 1.22) * soft(hello * 1.6) + 0.3 * sin(t * 0.43) * (1 - hello),
        u = poke / 1.2
      turn(m, 'live_duo_head', 0, 0, a + (u < 1 ? 2 * PI * soft(u) : 0))
      turn(m, 'live_duo_flame', 0.03 * sin(t * 2.3), 0.05 * sin(t * 1.7), 0)
      tall('live_duo_flame', 1.01 + 0.045 * sin(t * 7.1) + 0.025 * sin(t * 11.3))
      for (let i = 1; i < 4; i++) {
        const v = (t * 0.9 + i * 0.37) % 1.6
        turn(
          m,
          'live_duo_owlet_' + i,
          0,
          0,
          0.12 * sin(t * 1.1 + i),
          v < 0.5 ? (0.18 + 0.22 * hello) * sin((v / 0.5) * PI) : 0,
        )
      }
      turn(m, 'live_duo_teacher', 0.1 * max(0, sin(t * 1.9)), 0, 0.3 * sin(t * 0.5))
      shift('live_duo_eyes', 0.3 * clamp(1.6 * sin(t * 0.7), -1, 1))
      break
    }
    // the ghost shrinks away with a spin, is gone for two seconds and pops back; the hot dog dances, the melting one runs down and comes back
    case 'snapchat': {
      const v = poke < 4 ? poke : (t % 14) - 9,
        k = v < 0 ? 1 : v < 0.5 ? 1 - soft(v / 0.5) : v < 2.5 ? 0 : pop((v - 2.5) / 0.6)
      turn(m, 'live_snap_ghost', 0, 0, v > 0 && v < 0.5 ? 2 * PI * soft(v / 0.5) : 0, k === 1 ? 0.12 * sin(t * 1.2) : 0)
      part('live_snap_ghost')?.scale.multiplyScalar(max(0.001, k))
      turn(m, 'live_snap_hotdog', 0, 0, 0.35 * sin(t * 2.6), 0.25 * abs(sin(t * 2.6)))
      const u = t % 11,
        w = u < 5 ? 1 : u < 7.5 ? 1 - 0.97 * soft((u - 5) / 2.5) : u < 9.5 ? 0.03 : 0.03 + 0.97 * pop((u - 9.5) / 0.7)
      turn(m, 'live_snap_melt', 0, 0, 0)
      tall('live_snap_melt', max(0.03, w))
      break
    }
    // the bubble bobs, a click shakes it; the cat's tail swings; one says goodbye for ever
    case 'zoom': {
      const s = poke < 1 ? 0.05 * sin(poke * 40) * (1 - poke) : 0
      turn(m, 'live_zoom_bubble', 0, s, 0, 0.1 * sin(t * 1.3))
      turn(m, 'live_zoom_tail', 0, 0.22 * sin(t * 1.1), 0.1 * sin(t * 0.7))
      turn(m, 'live_zoom_goodbye', 0, 0.07 * sin(t * 2.4), 0.35 * sin(t * 0.8))
      break
    }
    // a click: the pin wobbles about its foot (one degree at most, its head must stay over its own plot), the cards under it fall on the roof and are pinned up again
    case 'pinterest': {
      const s = poke < 3 ? 0.0165 * sin(poke * 9) * (1 - poke / 3) : 0
      turn(m, 'live_pinterest_pin', s, 0.3 * s, 0)
      for (let i = 1; i < 6; i++) {
        const v = poke - 0.12 * i,
          f = v <= 0 || v > 4.4 ? 0 : v < 0.9 ? (v / 0.9) ** 2 : v < 3.4 ? 1 : 1 - soft(v - 3.4)
        turn(
          m,
          CARDS[i - 1][0],
          f > 0 ? 0 : 0.02 * sin(t * 1.4 + i),
          0,
          0.5 * f * (i - 3),
          -f * (CARDS[i - 1][1] - 5.5),
        )
      }
      turn(m, 'live_pinterest_needles', 0.09 * sin(t * 8.5), 0.07 * sin(t * 8.5 + 1.2), 0)
      shift('live_pinterest_friend', 0.12 * max(0, sin(t * 1.5)))
      const w = t % 9
      turn(m, 'live_pinterest_thief', 0, 0.06 * sin(t * 5.2), 0.12 * sin(t * 0.9), w < 4 ? 0.05 * abs(sin(t * 5.2)) : 0)
      break
    }
    // building sites: the crane turns slowly all the way round, its load goes with it; each in its own time
    case 'crane4':
    case 'crane5':
    case 'crane8': {
      const k = +id.slice(5)
      turn(m, 'live_crane', 0, 0, (k === 5 ? -1 : 1) * ((t * 2 * PI) / (64 + k * 3)) + k)
      break
    }
    // the wrecking ball swings out, comes back, strikes and bounces off; dust wells up, the loose letter rattles. The last drop grows on its tube and falls
    case 'theranos': {
      const u = t % 6.4,
        a = u < 0.5 ? 0.21 - 0.07 * sin((PI * u) / 0.5) : 0.21 - 0.51 * sin((PI * (u - 0.5)) / 5.9)
      turn(m, 'live_ball', 0, a, 0)
      turn(m, 'live_loose_letter', 0, 0.02 * sin(t * 1.3) + 0.13 * Math.exp(-1.1 * u) * sin(u * 8), 0)
      for (let i = 1; i < 4; i++) {
        const v = u - 0.13 * (i - 1)
        size('live_dust_' + i, soft(v / 0.55) * (1 - soft((v - 1.3) / 1.7)))
      }
      const d = t % 7,
        f = d - 5
      turn(m, 'live_drop', 0, 0, 0, f > 0 ? -min(8.6, 4.9 * f * f) : 0)
      part('live_drop')?.scale.multiplyScalar(f > 1.33 ? 0.001 : 0.15 + 0.85 * soft(d / 4))
      const e = t % 8
      size('live_smoke', soft(e / 3) * (1 - soft((e - 5) / 3)))
      break
    }
  }
}
