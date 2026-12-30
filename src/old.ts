/** What the oldest phones that can show the city still lack (iOS 15): the round corners of the canvas. Only one radius, no more is used here. Imported before everything else. */
type Pen = { roundRect?: unknown; moveTo: CanvasPath['moveTo']; arcTo: CanvasPath['arcTo']; closePath: CanvasPath['closePath'] }
export function corners(this: Pen, x: number, y: number, w: number, h: number, radius = 0): void {
  const r = Math.min(radius, w / 2, h / 2)
  this.moveTo(x + r, y)
  this.arcTo(x + w, y, x + w, y + h, r)
  this.arcTo(x + w, y + h, x, y + h, r)
  this.arcTo(x, y + h, x, y, r)
  this.arcTo(x, y, x + w, y, r)
  this.closePath()
}
for (const k of [globalThis.CanvasRenderingContext2D, globalThis.OffscreenCanvasRenderingContext2D] as ({ prototype: Pen } | undefined)[])
  if (k && !k.prototype.roundRect) k.prototype.roundRect = corners
