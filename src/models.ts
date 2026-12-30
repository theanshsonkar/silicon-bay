/** The packed models as the page carries them: files under city/buildings/<id>/<level>.mesh, city/things/<id>/<level>.mesh and city/cab/<level>.mesh. A new file is enough. */
import { apart, files, rides, trucks } from '#files'
import { gunzip } from './late.ts'
export const LEVELS = ['near', 'middle', 'far', 'tiny'] as const
export type Level = (typeof LEVELS)[number] | 'show' | 'ride' | 'small'
const text = new Map<string, string>()
for (const [k, v] of Object.entries(files)) {
  const m = /([^/]+)\/([^/]+)\.mesh$/.exec(k)
  if (m) text.set(`${m[1]}/${m[2]}`, v)
}
const count =
  Object.values(
    import.meta.glob<Record<string, Record<string, number>>>('../city/levels.json', { eager: true, import: 'default' }),
  )[0] ?? {}
/** how many triangles a level has */ export const triangles = (id: string, level: Level): number =>
  count[id]?.[level] ?? 0
/** only the simple shape of the city, not a finished model yet: what moves on it is still made here */ export const shape =
  (id: string): boolean => !!count[id]?.shape
/** only its moving parts are here, the house itself is in the baked city */ export const moving = (
  id: string,
): boolean => !!count[id]?.baked
/** Is there a real model for this building (or for "cab")? */
export const has = (id: string, level: Level): boolean => text.has(`${id}/${level}`)
/** bytes fetched so far (only when the models are files of their own) */ export const fetched = { bytes: 0, files: 0 }
const whole = async (from: string, what: string): Promise<Uint8Array> => {
  if (!apart) return gunzip(Uint8Array.from(atob(from.slice(from.indexOf(',') + 1)), c => c.charCodeAt(0)))
  const r = await fetch(from)
  if (!r.ok) throw new Error(`${what} ${r.status}`)
  const b = await r.arrayBuffer()
  fetched.bytes += b.byteLength
  fetched.files++
  return gunzip(new Uint8Array(b))
}
/** the six trucks, unpacked */ export const lorries = (): Promise<Uint8Array> => whole(trucks, 'trucks')
/** the ordinary car and the four rides, unpacked */ export const others = (): Promise<Uint8Array> =>
  whole(rides, 'rides')
/** The gzip file, as text (base64) inside the page or fetched from beside it; src/view/unpack.ts makes numbers from it. A lost connection is tried again a few times. */
export async function packed(id: string, level: Level): Promise<string | ArrayBuffer> {
  const s = text.get(`${id}/${level}`)!
  if (!apart) return s.slice(s.indexOf(',') + 1)
  for (let i = 0; ; i++)
    try {
      const r = await fetch(s)
      if (!r.ok) throw new Error(`${r.status}`)
      const b = await r.arrayBuffer()
      fetched.bytes += b.byteLength
      fetched.files++
      return b
    } catch (e) {
      if (i > 5) throw e
      await new Promise(d => setTimeout(d, 600 * 2 ** i))
    }
}
