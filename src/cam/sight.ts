import type { World } from '../sim/world.ts'
import type { Rig } from './rig.ts'
/** Tells the simulation what the camera can show, so that everything else is only counted and not posed. Until the worked-out table per road piece is there, this goes by distance. */
export class Sight {
  /** table[piece] = pieces that can be seen from it. Comes from the picture side's own calculation later. */ table:
    Uint8Array[] | null = null
  private x = 1e9
  private y = 1e9
  private kind = -1
  update(w: World, r: Rig): void {
    const kind = r.flat ? 0 : r.ez > 60 || r.fov < 0.4 ? 1 : 2,
      V = w.visible,
      S = Math.SQRT1_2
    w.frameOn = kind === 0
    if (kind === 0) {
      w.fx = r.lx
      w.fy = r.ly
      w.frx = S
      w.fry = S
      w.fux = -S
      w.fuy = S
      w.fw = (r.tall * r.aspect) / 2 + 8
      w.fh = r.tall / 2 / 0.515 + 14
    }
    if (kind === 2 && (this.kind !== 2 || (r.ex - this.x) ** 2 + (r.ey - this.y) ** 2 > 64)) {
      this.x = r.ex
      this.y = r.ey
      const T = this.table && w.watch.now >= 0 && r.showing !== 'street' ? this.table[w.watch.now] : null,
        P = w.net.pieces
      for (let i = 0; i < P.length; i++)
        V[i] = T ? T[i] : (P[i].at[0] - r.ex) ** 2 + (P[i].at[1] - r.ey) ** 2 < 280 * 280 ? 1 : 0
    } else if (kind !== 2 && this.kind !== kind) V.fill(1)
    this.kind = kind
  }
}
