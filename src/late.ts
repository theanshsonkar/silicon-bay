/** Some browsers never answer instead of saying no. How everything is read and what happens when it fails: layer/open.ts. */
export { gate, gunzip, late, note, NOTES, pause, stream, tries } from './layer/open.ts'
const page =
  typeof document === 'undefined'
    ? null
    : (window as unknown as { step?: (name: string | null, bad?: unknown) => void })
/** How far the loading really is, 0 to 1. The page never goes back and never guesses. */
export const far = (v: number): void => (page as unknown as { progress?: (v: number) => void } | null)?.progress?.(v)
/** From one mark to the next while these pieces of work are finished, one after the other in any order. */
export const counted = async (from: number, to: number, work: Promise<unknown>[]): Promise<void> => {
  let n = 0
  await Promise.all(work.map(w => w.then(() => far(from + ((to - from) * ++n) / work.length))))
  far(to)
}
/** Names the step the start is at now; the page shows it when it takes too long (small script in index.html). null: everything stands. */
export const step = (name: string | null): void => page?.step?.(name)
/** a time mark for measurements; nobody else listens */
export const mark = (name: string): void => (globalThis as unknown as { mark?: (n: string) => void }).mark?.(name)
