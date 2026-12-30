/** Quality steps, from today's full look down to what an old phone can carry. A weak computer gets a softer picture and fewer passers-by, never a different city. */
export interface Step {
  /** points of the picture per point of the page, at most */ dots: number
  /** four values a point from above */ fine: boolean
  /** soft upper and lower edge */ tilt: boolean
  /** room for squares of the kept picture, as a multiple of what one picture needs */ kept: number
}
export const STEPS: readonly Step[] = [
  { dots: 2, fine: true, tilt: true, kept: 1.4 }, // when the graphics memory is short: first fewer kept squares, then two values a point, the dots last
  { dots: 2, fine: true, tilt: true, kept: 1.1 },
  { dots: 2, fine: false, tilt: true, kept: 1.1 },
  { dots: 1.5, fine: false, tilt: true, kept: 1.1 },
  { dots: 1.25, fine: false, tilt: false, kept: 1.1 },
  { dots: 1, fine: false, tilt: false, kept: 1.1 },
  { dots: 0.8, fine: false, tilt: false, kept: 1.1 },
]
/** a phone: fingers and a small screen. It gets everything, only less fine, and less of the graphics memory is used. */
export const PHONE =
  typeof matchMedia === 'function' &&
  matchMedia('(pointer: coarse)').matches &&
  Math.min(screen.width, screen.height) < 600
export const LAST = STEPS.length - 1
