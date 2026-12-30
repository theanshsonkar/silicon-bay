/** The one map file. World metres, x and y on the ground, z up. All places are world coordinates, so the same numbers can be painted in Blender. */
export type P2 = [number, number]
export type P3 = [number, number, number?]
export interface RoadDef {
  id: string
  name: string
  width: number
  /** centre line; third number is height (bridge) */
  points: P3[]
  /** the road was made shorter: metres missing at its beginning, and its whole length before; its pieces keep their names */ s0?: number
  was?: number
  /** true: a smooth curve is laid through the points. false: points are joined as they are */
  smooth?: boolean
  closed?: boolean
  /** lanes in the direction of the points, lanes against it. Right-hand traffic. [1,0] is one way */
  lanes?: [number, number]
  speed?: number
  /** pavement width right and left of the point direction, 0 = none */
  walk?: [number, number]
  /** exact outline of the deck of a bridge, seen from above */ deck?: P2[]
}
export interface JunctionDef {
  id: string
  at: P2
  roads: string[]
}
/** The road leaves the visible city here: cars disappear and new ones arrive. With a turning circle they go round it and come back, and so may the visitor. */
export interface GateDef {
  road: string
  end: 'start' | 'end'
  /** middle of the circle; radius of the middle of its lane, of the kerb inside, of the asphalt */ turn?: {
    at: P2
    r: number
    island: number
    outer: number
    /** its draw list in the baked city */ list?: string
  }
}
export interface ZebraDef {
  id: string
  road: string
  at: P2
  width: number
}
/** One building. Companies and free plots come from city/buildings/<id>/building.json; everything that is left out is worked out at the start. */
export interface BuildingDef {
  id: string
  name: string
  kind: 'company' | 'filler' | 'house' | 'garage' | 'title'
  outline: P2[]
  /** openings inside the outline (the counter of an O) */ holes?: P2[][]
  height: number
  /** height once the opening is over (the big letters sink) */ low?: number
  /** the real bodies on the plot, as upright boxes, where they are known: middle, size, top. Cameras then keep clear of these instead of the whole plot */
  body?: { at: P2; size: P2; top: number }[]
  /** state of a plot */
  state?: 'company' | 'free'
  /** moved in by tools/plot.ts: its folder in startups/ */ startup?: string
  card?: Card
  /** place on the street where the cab passes. Left out: the best place is found. halt: the cab stops and opens its doors */
  stop?: { road?: string; at?: P2; side?: 'right' | 'left'; halt?: boolean }
  /** where the real model stands: its zero point and its turn in degrees. The files lie in the same folder; left out: middle of the outline */
  model?: { at: P2; turn?: number }
  /** what the chimney gives out instead of smoke: short texts in bubbles and small icons, in this order, again and again */
  chimney?: Chimney
  /** a front that lives: a grid of commits that light up in waves */
  front?: {
    kind: 'commits'
    cols: number
    rows: number
    /** the wall: left lower corner, right lower corner, height above ground, height of the grid */ from?: P2
    to?: P2
    z?: number
    h?: number
  }
  /** a launch pad with a catching tower. at: the model's own zero point in the world, turn in degrees; left out: worked out from the plot. */
  launch?: { at?: [number, number, number]; turn?: number }
  /** eggs beside the pavement: now and then one wobbles, opens, and one or two founders run off towards another district (`to`). They are people of the city, not extra ones */
  eggs?: {
    /** near the door; left out: the pavement nearest to the middle */ at?: P2
    every?: number
    count?: number
    to?: string
    /** eggs of the finished model: x, y of the place where the founders come out; then none stand on the pavement */ spots?: P2[]
  }
  /** a figure that greets the cab (live_arm, live_head), a turning star (live_star), a screen with own pictures (live_screen_wall). Places: x, y, height, direction in radians; left out: worked out from the roof */
  campus?: {
    figure?: [number, number, number, number]
    star?: [number, number, number]
    screen?: [number, number, number, number]
  }
  /** a water tower (live_gauge: its zero point at the lower edge, its height follows the level) that every question bubble of the chimney empties a little; a truck (live_truck, live_hose) fills it up. at: foot of the tower; truck: its way on the plot, last point beside the tower; seconds: from full to empty */
  tank?: { at?: [number, number, number]; truck?: P2[]; seconds?: number }
  /** a small scene in front of the house (names: src/show/stories.ts). Its place is found by itself; at and dir (degrees, away from the house) put it somewhere else */
  story?: { name: string; at?: P2; dir?: number }
  /** a crane on the roof brings a new sign now and then, holds it almost in place and takes it away again (live_crane, live_newsign, live_letter, live_caret). text: what stands on the sign */
  crane?: { text: string; every?: number }
  /** a pixel dinosaur that runs on the roof; from, to: the track (left out: along the longest wall), z: height of the track */
  dino?: { from?: P2; to?: P2; z?: number }
  /** parts named live_wave_1, 2, ... that pulse softly with a beat */
  pulse?: { bpm?: number; waves?: number }
  /** small birds that live here and fly out now and then. hatch: where they come out */
  flock?: { every?: number; count?: [number, number]; hatch?: [number, number, number] }
  /** what stands on a free plot meanwhile */ use?: string
  /** place in the building time-lapse. Left out: found by itself */
  growth?: { start?: number; seconds?: number }
  /** loaded together; left out: the street the plot lies on */
  district?: string
}
export type Puff = { text: string } | { icon: string }
export interface Chimney {
  puffs: Puff[]
  at?: [number, number, number]
  /** seconds between two puffs */ every?: number
}
export interface Card {
  /** heading of the card, if it says more than the name */ title?: string
  /** at most seven words for the small screen in the cab */ short?: string
  /** a small true story, with its source in city/companies.json */ fact?: string
  line: string
  /** true once somebody has checked it at the source */ checked: boolean
  link?: string
}
/** Where the cab passes or halts. side: the building lies on this side of the road's point direction */
export interface StopDef {
  id: string
  building: string
  road: string
  at: P2
  side: 'right' | 'left'
  halt: boolean
}
/** at: zero point of the model; turn in degrees; size: length, width, height in metres; growth: its moment in the opening, the houses on the far side of the water wait for its end */
export interface ThingDef {
  id: string
  at: P2
  turn: number
  size: [number, number, number]
  growth: { start: number; seconds: number }
}
/** People standing together */
export interface SpotDef {
  at: P2
  n: number
  looks: P2
}
/** One camera place for the street cameras and the film. target 'cab' follows the cab. lens: millimetres on a 36 mm wide picture */
export interface ShotDef {
  id: string
  road: string
  at: P2
  place: [number, number, number]
  target: 'cab' | [number, number, number]
  lens: number
  reach: number
}
/** One shot of the film: the camera at two or more moments. fov: angle of view from top to bottom in degrees, for the wide and for the upright picture; `tall` holds other places for the upright one if needed.
 *  events: something that happens in it, `at` seconds after its start (launch, catch, birds, bubbles, commit, doors). cab: where the cab is when the shot starts: so many metres before a company, or at a place on a road */
export interface ReelKey {
  t: number
  eye: [number, number, number]
  look: [number, number, number]
}
/** where the cab waits in the opening and on the first tour; `dir` in degrees */
export interface StartDef {
  at: P2
  dir: number
  /** way out of a bay beside the road, up to its lane, and the speed on it (m/s) */ out?: P2[]
  speed?: number
  /** the company the cab goes to first */ first?: string
}
export interface ReelShot {
  id: string
  name?: string
  seconds: number
  fov: { wide: number; upright: number }
  key: ReelKey[]
  tall?: ReelKey[]
  /** the opening runs in this shot */ opening?: boolean
  events?: { name: string; at: number; building?: string }[]
  cab?: { building: string; before: number } | { road: string; s: number } | { at: P2; dir?: number; wait?: number }
}
export interface TreeDef {
  at: P2
  kind: string
  scale: number
}
export interface MapFile {
  format: 1
  name: string
  defaults: { speed: number; walk: number; walkLine: number; piece: number }
  /** outline of what a picture may show; gates lie on it or outside */
  area: P2[]
  roads: RoadDef[]
  junctions: JunctionDef[]
  gates: GateDef[]
  zebras: ZebraDef[]
  buildings: BuildingDef[]
  /** closed way of the cab as points in driving direction; places off this way are added by the shortest detour */
  trip?: P2[]
  /** without a trip: order of the companies. What is missing is added where it costs the least way */
  tour?: string[]
  spots?: SpotDef[]
  shots?: ShotDef[]
  reel?: ReelShot[]
  start?: StartDef
  water: P2[][]
  trees: TreeDef[]
  chargers?: ChargerDef[]
  /** places where the road is wider: outlines beside a road; the pavement goes round them */ bays?: P2[][]
  /** real things that are no building (the bridge): a model with the same name stands in city/things/<id>/ */ things?: ThingDef[]
  /** the stops of the tour at which the camera leaves the cab and shows the house (city/visits.json, may be corrected by hand there) */
  visits?: VisitDef[]
}
/** t: seconds since the camera is there; with `to`: metres the cab has driven since the stop. fov: angle of view from top to bottom in radians, left out: the usual lens */
export interface VisitKey {
  t: number
  eye: [number, number, number]
  look: [number, number, number]
  fov?: number
}
/** at: the company where the cab halts. seconds: how long the camera stays. show: which company has its moment from when on. launch: the rocket starts. to: the cab does not halt but rolls on slowly (speed) to this company, and the camera goes along */
export interface VisitDef {
  at: string
  seconds: number
  show: { id: string; t: number }[]
  wide: VisitKey[]
  tall: VisitKey[]
  launch?: boolean
  to?: string
  speed?: number
  fixed?: boolean
  note?: string
}
/** A row of charging bays beside a road. A free bay gets a visitor now and then, in the others cars stand. drive: way of a car from its lane past the bays and back to the lane. heading: how a car stands in its bay (it drives in nose first), in radians */
export interface ChargerDef {
  id: string
  name: string
  bays: { at: P2; heading: number; car?: string }[]
  posts: P2[]
  drive: P2[]
  speed: number
  roof?: number[]
  area?: number[]
}
