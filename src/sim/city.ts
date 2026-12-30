import type { BuildingDef, MapFile } from './mapformat.ts'
/** Streets plus one entry per building. */
export type Streets = Omit<MapFile, 'buildings'> & { buildings?: BuildingDef[] }
export function joinCity(streets: Streets, entries: BuildingDef[]): MapFile {
  return { ...streets, buildings: [...entries].sort((a, b) => (a.id < b.id ? -1 : 1)).concat(streets.buildings ?? []) }
}
