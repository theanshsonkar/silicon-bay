import source from 'three/examples/jsm/libs/meshopt_decoder.module.js?raw'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { gunzip, note, stream } from '../late.ts'
/** Packed text -> numbers for the graphics card. Runs in threads of its own, made from this very file, so that the page can be one file; where that is not allowed it runs here, one part per picture. */
export interface PartRaw {
  name: string
  kind: string
  at: number[]
  min: number[]
  verts: number
  index: number
  uv?: number[]
  /** x y z (steps of the grid), colour + group * 256 */ place: Uint16Array
  /** normal, light */ turn: Int8Array
  list: Uint16Array | Uint32Array
  max: number[]
}
export interface Raw {
  grid: number
  groups: number
  colours: number[][]
  foot: number[][]
  points: Record<string, number[]>
  loneAt?: number[][]
  moves?: { name: string; at: number[] }[]
  /** moving parts in one drawing; third number of `foot` = which one */ lone?: string[]
  parts: PartRaw[]
  ms: number
}
type Coder = Pick<typeof MeshoptDecoder, 'ready' | 'decodeVertexBuffer' | 'decodeIndexBuffer'>
/** Everything it needs is given to it: this function is also sent as text into the threads. */
async function work(
  text: string | ArrayBuffer,
  D: Coder,
  rest: () => Promise<void>,
  unzip: (z: Uint8Array<ArrayBuffer>) => Promise<Uint8Array>,
): Promise<Raw> {
  await D.ready
  let t = performance.now(),
    ms = 0
  const pause = async (): Promise<void> => {
    ms += performance.now() - t
    await rest()
    t = performance.now()
  }
  const tick = async (): Promise<void> => {
    if (performance.now() - t > 2.5) await pause()
  } // on the page: never long at a time
  let z: Uint8Array<ArrayBuffer>
  if (typeof text !== 'string') z = new Uint8Array(text)
  else {
    z = new Uint8Array(Math.floor(text.length / 4) * 3 - (text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0))
    for (let f = 0, o = 0; f < text.length; f += 65536) {
      const s = atob(text.slice(f, f + 65536))
      for (let i = 0; i < s.length; i++) z[o++] = s.charCodeAt(i)
      await tick()
    }
  }
  await pause()
  const b = await unzip(z),
    n = new DataView(b.buffer).getUint32(0, true),
    h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))),
    B = b.subarray(4 + n)
  t = performance.now()
  for (const p of h.parts) {
    const v = new Uint8Array(p.verts * 12),
      ix = new Uint8Array(p.index * 4)
    D.decodeVertexBuffer(v, p.verts, 12, B.subarray(p.v[0], p.v[0] + p.v[1]))
    await tick()
    D.decodeIndexBuffer(ix, p.index, 4, B.subarray(p.i[0], p.i[0] + p.i[1]))
    const q = new Uint16Array(v.buffer),
      c = new Int8Array(v.buffer),
      place = new Uint16Array(p.verts * 4),
      turn = new Int8Array(p.verts * 4),
      max = [0, 0, 0]
    for (let i = 0; i < p.verts; i++) {
      if ((i & 4095) === 4095) await tick()
      for (let k = 0; k < 4; k++) {
        place[i * 4 + k] = q[i * 6 + k]
        turn[i * 4 + k] = c[i * 12 + 8 + k]
      }
      for (let k = 0; k < 3; k++) if (q[i * 6 + k] > max[k]) max[k] = q[i * 6 + k]
    }
    const I = new Uint32Array(ix.buffer)
    p.place = place
    p.turn = turn
    p.list = p.verts < 65536 ? Uint16Array.from(I) : I
    p.max = max
    await tick()
  }
  h.ms = ms + performance.now() - t
  return h
}
let threads: Worker[] = [],
  broken = typeof Worker === 'undefined',
  next = 0,
  id = 0
const wait = new Map<
  number,
  { text: string | ArrayBuffer; done: (r: Raw) => void; no: (e: unknown) => void; h: number }
>()
export const how = {
  /** 'threads' or 'here' */ way: 'threads',
  /** milliseconds of the page's own thread that unpacking has cost, longest single piece */ here: 0,
  longest: 0,
  /** in the threads */ there: 0,
  files: 0,
  /** why the threads do not run, in the browser's own words */ why: '',
}
/** Threads from a blob address; some browsers refuse that for a page opened as a file, then from a data address; then none. */
let round = 0,
  alive = false,
  begun = 0
function start(): void {
  round++
  begun = performance.now()
  const code = `${source.replace(/export\s*\{[^}]*\};?\s*$/, '')}\nconst work=${work.toString()},unzip=${stream.toString()};\nonmessage=async e=>{try{const r=await work(e.data.text,MeshoptDecoder,async()=>{},unzip);postMessage({id:e.data.id,r},r.parts.flatMap(p=>[p.place.buffer,p.turn.buffer,p.list.buffer]))}catch(x){postMessage({id:e.data.id,bad:String(x)})}}`,
    url =
      round === 1
        ? URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
        : 'data:text/javascript;charset=utf-8,' + encodeURIComponent(code)
  for (let i = 0; i < 2; i++) {
    const w = new Worker(url)
    w.onmessage = e => {
      const j = wait.get(e.data.id)
      if (!j) return
      alive = true
      if (e.data.bad) {
        lost(e.data.id, e.data.bad)
        return
      }
      wait.delete(e.data.id)
      clearTimeout(j.h)
      how.there += e.data.r.ms
      j.done(e.data.r)
    }
    w.onerror = e => {
      e.preventDefault()
      fail(e.message || 'the browser refused the thread')
    }
    threads.push(w)
  }
}
/** The threads do not run on this computer: everything that waits is done here. */
function fail(why = ''): void {
  if (broken) return
  how.why += `${round === 1 ? 'blob' : 'data'}: ${why}; `
  note(`models ${round === 1 ? 'blob' : 'data'}: ${why}`)
  for (const w of threads) {
    w.onmessage = w.onerror = null
    w.terminate()
  }
  threads = []
  if (round < 2 && !alive)
    try {
      start()
      let i = 0
      for (const [id, j] of wait) threads[i++ % threads.length].postMessage({ id, text: j.text })
      return
    } catch (x) {
      how.why += `data: ${String(x)}; `
    }
  broken = true
  how.way = 'here'
  for (const w of threads) w.terminate()
  threads = []
  const all = [...wait.values()]
  wait.clear()
  for (const j of all) {
    clearTimeout(j.h)
    here(j.text).then(j.done, j.no)
  }
}
/** One file got no answer from its thread, or a bad one: it is done here. After three such files the threads are not asked any more. */
function lost(k: number, why: unknown): void {
  const j = wait.get(k)
  if (!j) return
  wait.delete(k)
  clearTimeout(j.h)
  note(`models: ${String(why)}`)
  here(j.text).then(j.done, j.no)
  if (++missed >= 3) fail('too many faults')
}
let missed = 0
/** somebody else found out already that threads do not answer in this browser */ export function alone(): void {
  if (!alive && !broken) {
    round = 2
    fail('not asked again')
  }
}
let line: Promise<unknown> = Promise.resolve()
function here(text: string | ArrayBuffer): Promise<Raw> {
  let t = 0
  const r = line.then(() => {
    t = performance.now()
    return work(
      text,
      MeshoptDecoder,
      async () => {
        const d = performance.now() - t
        how.here += d
        how.longest = Math.max(how.longest, d)
        await new Promise(r => setTimeout(r, 12))
        t = performance.now()
      },
      gunzip,
    )
  })
  line = r.catch(() => 0)
  return r
}
export function unpack(text: string | ArrayBuffer, threaded = true): Promise<Raw> {
  how.files++
  if (!threaded) {
    how.way = 'here'
    return here(text)
  }
  if (!broken && !threads.length)
    try {
      start()
    } catch (x) {
      fail(String(x))
    }
  if (broken) return here(text)
  return new Promise((done, no) => {
    const k = ++id
    wait.set(k, {
      text,
      done,
      no,
      h: setTimeout(
        () => {
          if (alive) lost(k, 'no answer')
        },
        12000 + 1500 * wait.size,
      ) as unknown as number,
    })
    threads[next++ % threads.length].postMessage({ id: k, text })
    watch()
  })
}

let watching = false
/** The threads have never answered although the page itself was not busy: do without them. One slow file is no reason. */
function watch(): void {
  if (watching || alive) return
  watching = true
  let calm = 0,
    last = performance.now()
  const look = (): void => {
    const now = performance.now()
    if (now - last < 400) calm += now - last
    last = now
    if (alive || broken) {
      watching = false
      return
    }
    if (calm > 5000 && now - begun > 5000) {
      watching = false
      fail('no answer')
      if (!broken) watch()
      return
    }
    setTimeout(look, 200)
  }
  setTimeout(look, 200)
}
