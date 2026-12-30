import { expect, test, vi } from 'vitest'
import config from '../city/stats.json' with { type: 'json' }
import { cameFrom, people, stats, Stats } from '../src/stats.ts'
test('visitor numbers: without a key or an address nothing is ever sent', () => {
  vi.useFakeTimers()
  const post = vi.fn(async () => 0)
  for (const [k, a] of [
    ['', ''],
    ['', 'https://example.com'],
    ['phc_x', ''],
    ['phc_x', 'http://example.com'],
  ]) {
    const s = new Stats(k, a, post)
    s.event('loaded')
    s.begin()
    s.event('ride finished')
    vi.advanceTimersByTime(60000)
    s.flush(true)
  }
  expect(post).not.toHaveBeenCalled()
  vi.useRealTimers()
  expect(config.key, 'only the public key of a project may stand here').toMatch(/^(phc_\w+)?$/)
  expect(stats.on, 'nothing is sent from anywhere but the real site').toBe(false)
})
test('visitor numbers: only after the opening, in bundles, without a person or a place, silent when it fails', async () => {
  vi.useFakeTimers()
  const sent: {
    a: string
    b: { api_key: string; batch: { event: string; distinct_id: string; properties: Record<string, unknown> }[] }
  }[] = []
  let bad = false
  const s = new Stats(' phc_test ', 'https://example.com/', async (a, b) => {
    sent.push({ a, b: JSON.parse(b) })
    if (bad) throw new Error('blocked')
  })
  s.event('loaded', { seconds: 3 })
  s.event('opening', { way: 'seen' })
  vi.advanceTimersByTime(60000)
  expect(sent.length).toBe(0)
  s.begin()
  s.event('company', { name: 'GitHub', how: 'ride' })
  await vi.advanceTimersByTimeAsync(20000)
  expect(sent.length).toBe(1)
  const q = sent[0].b
  expect(sent[0].a).toBe('https://example.com/batch/')
  expect(q.api_key).toBe('phc_test')
  expect(q.batch.map(e => e.event)).toEqual(['loaded', 'opening', 'company'])
  for (const e of q.batch) {
    expect(e.properties.$process_person_profile).toBe(false)
    expect(e.properties.$geoip_disable).toBe(true)
    expect(e.distinct_id).toBe(q.batch[0].distinct_id)
  }
  expect(new Stats('k', 'https://e.de', async () => 0)['id' as never]).not.toBe(q.batch[0].distinct_id)
  bad = true
  for (let i = 0; i < 6; i++) {
    s.event('x')
    await vi.advanceTimersByTimeAsync(20000)
  }
  expect(sent.length, 'after three failures it is left alone').toBe(4)
  vi.useRealTimers()
})
test('people here now: only a real number counts', () => {
  expect(people('127')).toBe(127)
  expect(people('{"now":12}')).toBe(12)
  expect(people('{"online":3.0}')).toBe(3)
  for (const t of ['', 'x', '<html>', '{}', '{"now":"12"}', '-1', '0', 'null', '[1]', '1e99'])
    expect(people(t), t).toBeNull()
})
test('where somebody came from: the name of the site, never the page', () => {
  const own = 'silicon-bay.pages.dev'
  for (const [link, search, name] of [
    ['https://t.co/abc', '', 'X'],
    ['https://x.com/somebody/status/1', '', 'X'],
    ['https://www.reddit.com/r/webdev/comments/1', '', 'Reddit'],
    ['android-app://com.reddit.frontpage/', '', 'Reddit'],
    ['https://www.google.co.in/', '', 'Google'],
    ['https://news.ycombinator.com/item?id=1', '', 'Hacker News'],
    ['https://some.blog/secret/page?q=1', '', 'some.blog'],
    ['https://notx.com/', '', 'notx.com'],
    ['https://' + own + '/', '', 'direct'],
    ['', '', 'direct'],
    ['', '?from=reddit', 'Reddit'],
    ['', '?from=x', 'X'],
    ['', '?from=<b>', 'direct'],
  ])
    expect(cameFrom(link, search, own), link + search).toBe(name)
})
