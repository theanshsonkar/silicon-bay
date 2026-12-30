import type { MapFile } from './mapformat.ts'
import { Net } from './net.ts'
import { Rng } from './rng.ts'
import { Traffic } from './traffic.ts'
import { People } from './people.ts'
import { Cab, DRIVE } from './cab.ts'
import { AWAY, Charger } from './charger.ts'
import { Eggs } from './eggs.ts'
import { PieceWatch } from './pieces.ts'
import { Room } from './room.ts'

export const DT = 1 / 30
export interface WorldOptions {
  seed?: number
  cars?: number
  people?: number
  net?: Net
}

/** The living city without any picture. Same seed and same wishes give the same city, whatever the camera shows: what is not seen is driven and walked by the same rules, only its pose is not worked out. */
export class World {
  readonly net: Net
  readonly traffic: Traffic
  readonly people: People
  readonly cab: Cab
  readonly watch: PieceWatch
  readonly eggs: Eggs[]
  readonly chargers: Charger[]
  readonly room: Room
  time = 0
  private rest = 0
  /** part of a step that has not been simulated yet, 0 to 1: the picture blends between the last two poses */
  blend = 0
  /** The moment the picture shows. The city itself goes in steps of 1/30 second; what is drawn lies between the last two steps, and everything that is worked out from a time takes this one, or it would stand still in every second picture. */
  get now(): number {
    return Math.max(0, this.time - DT + this.blend * DT)
  }
  /** pieces that can be seen from where the cab is, 1 = yes. Filled by the picture side from the worked-out table. */
  readonly visible: Uint8Array
  /** what a flat camera (bird's-eye) shows: middle and half size along the screen axes; off when `frameOn` is false */
  frameOn = false
  fx = 0
  fy = 0
  fw = 0
  fh = 0
  frx = 1
  fry = 0
  fux = 0
  fuy = 1
  /** work out all poses, seen or not (tests, and while the visitor steers) */ all = false
  private sees = (piece: number, x: number, y: number): boolean => {
    if (piece >= 0 && this.visible[piece] === 0) return false
    if (!this.frameOn) return true
    const dx = x - this.fx,
      dy = y - this.fy
    return Math.abs(dx * this.frx + dy * this.fry) < this.fw && Math.abs(dx * this.fux + dy * this.fuy) < this.fh
  }
  private lastPiece = -2
  private lastMode = -1
  private pieceTime = 0
  constructor(map: MapFile, o: WorldOptions = {}) {
    const seed = o.seed ?? 1
    this.net = o.net ?? new Net(map)
    this.visible = new Uint8Array(this.net.pieces.length).fill(1)
    this.traffic = new Traffic(
      this.net,
      o.cars ??
        Math.min(
          52,
          Math.round(this.net.lanes / 70),
        ) /* a small map gets fewer, or they would stand in each other's way */,
      new Rng(seed),
    )
    this.people = new People(this.net, this.traffic, o.people ?? 150, new Rng(seed ^ 0x5bd1e995))
    this.cab = new Cab(this.net, this.traffic, this.people)
    this.traffic.scatter()
    if (map.start) this.traffic.trucks(map.start.at[0], map.start.at[1])
    this.eggs = map.buildings
      .filter(b => b.eggs && b.state !== 'free')
      .map((b, i) => new Eggs(b, map, this.people, seed + i * 97))
    this.chargers = (map.chargers ?? []).map(
      (d, i) => new Charger(d, this.net, this.traffic, this.people, new Rng(seed ^ (0x3c6ef372 + i))),
    )
    this.room = new Room(this.net, this.traffic, this.people)
    this.watch = new PieceWatch(this.net)
    this.traffic.draw(this.sees, true)
    this.look()
  }
  step(): void {
    const T = this.traffic,
      all = this.all || T.cabFree || this.cab.mode === DRIVE,
      h0 = T.H[0]
    this.time += DT
    for (let i = 0; i < this.eggs.length; i++) this.eggs[i].step(this.time)
    this.people.step(DT)
    T.step(DT)
    for (let i = 0; i < this.chargers.length; i++) {
      const q = this.chargers[i]
      q.step(DT)
      if (q.car > 0 && T.mode[q.car] === AWAY) {
        const p = this.net.field.pieceAt(T.X[q.car], T.Y[q.car])
        if (p >= 0) T.piece[q.car] = p
        T.seen[q.car] = this.all || this.sees(T.piece[q.car], T.X[q.car], T.Y[q.car]) ? 1 : 0
      }
    }
    this.cab.step(DT)
    T.draw(this.sees, all)
    this.cab.after(DT, h0)
    this.room.step(this.cab.nextVisit, this.cab.nextIn, this.cab.outside)
    this.people.draw(this.sees, DT, all)
    this.look()
  }
  private look(): void {
    const T = this.traffic,
      p = T.piece[0],
      C = this.cab
    this.pieceTime += DT
    if (p === this.lastPiece && C.mode === this.lastMode && this.pieceTime < 1) return
    this.lastPiece = p
    this.lastMode = C.mode
    this.pieceTime = 0
    const free = T.cabFree
    if (!free) this.path.set(T.path.subarray(0, this.path.length))
    this.watch.update(p, C.onLink, C.onS, free ? null : this.path, 90)
  }
  private path = new Int32Array(12)
  /** Lets real time pass. After a pause of the tab nothing is made up for. */
  advance(seconds: number): number {
    this.rest += Math.min(seconds, 0.1)
    let n = 0
    while (this.rest >= DT) {
      this.step()
      this.rest -= DT
      n++
    }
    this.blend = this.rest / DT
    return n
  }
}
