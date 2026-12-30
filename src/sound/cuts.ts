import { CUTS2, FILES2 } from './more.ts'
import { CUTS as A, FILES as B, type Cut } from './table.ts'
export type { Cut }
/** Both sets of sounds together. */
export const CUTS: Record<string, Cut> = { ...A, ...CUTS2 },
  FILES = { ...B, ...FILES2 }
