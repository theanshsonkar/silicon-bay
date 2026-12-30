/** How far the picture reaches. In Safari on an iPhone it is as tall as the whole screen, also behind the clock and the address bar (index.html works it out before anything else is there: window.edge); everywhere else it is the window.
 *  Buttons stay in the window; only what belongs to the picture itself counts with these numbers. */
interface Edge {
  on: boolean
  /** points of the picture above the window */ top: number
  /** its whole height */ h: number
}
const E = (): Edge | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { edge?: Edge }).edge
export const frame = {
  get on(): boolean {
    return !!E()?.on
  },
  get h(): number {
    const e = E()
    return e?.on ? e.h : innerHeight
  },
  get top(): number {
    const e = E()
    return e?.on ? e.top : 0
  },
  /** a point of the window -> place in the picture, as the camera counts: middle 0, up, in heights of the picture */ at(
    x: number,
    y: number,
  ): [number, number] {
    return [(x - innerWidth / 2) / frame.h, 0.5 - (y + frame.top) / frame.h]
  },
}
let was = ''
/** Should the browser not draw the picture behind its bars, then at least the colour of the picture's edge is there: sky on the road, grass from above. */
export function tint(above: boolean): void {
  const c = above ? '#b3c07e' : '#bfccd5'
  if (c === was || !frame.on) return
  was = c
  document.documentElement.style.setProperty('--edge', c)
}
