import { packed } from './sound/files.ts'
/** One file for everything: the sounds are inside the page as text. */
export const SOUNDS = packed(async () => {
  const [a, b] = await Promise.all([import('./sound/packed.ts'), import('./sound/packed-more.ts')])
  return { ...a.PACKED, ...b.PACKED2 }
})
