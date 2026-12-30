import { joinCity, type Streets } from './sim/city.ts'
import type { BuildingDef, MapFile, VisitDef } from './sim/mapformat.ts'
/** The city of the page: streets plus every building folder found under city/buildings. A new folder is enough to be on the map, on the tour, on a card and in the opening. */
const streets = import.meta.glob<Streets>('../city/streets.json', { eager: true, import: 'default' }),
  entries = import.meta.glob<BuildingDef>('../city/buildings/*/building.json', { eager: true, import: 'default' })
const visits = import.meta.glob<{ visits: VisitDef[] }>('../city/visits.json', { eager: true, import: 'default' })
export const city = (): MapFile => ({
  ...joinCity(Object.values(streets)[0], Object.values(entries)),
  visits: Object.values(visits)[0]?.visits,
})
