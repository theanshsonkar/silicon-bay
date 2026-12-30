import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { joinCity } from '../src/sim/city.ts'
import type { BuildingDef, MapFile } from '../src/sim/mapformat.ts'
const root = new URL('../city/', import.meta.url),
  read = (u: URL): any => JSON.parse(readFileSync(u, 'utf8'))
export const readEntries = (): BuildingDef[] =>
  readdirSync(new URL('buildings/', root), { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => read(new URL(`buildings/${d.name}/building.json`, root)))
export const readCity = (visits = true): MapFile => {
  const f = new URL('visits.json', root),
    m = joinCity(read(new URL('streets.json', root)), readEntries())
  return visits && existsSync(f) ? { ...m, visits: read(f).visits } : m
}
/** 'city' or the name of a file in maps/ */
export const readMap = (name: string): MapFile =>
  name === 'city' ? readCity() : read(new URL(`../maps/${name}.json`, import.meta.url))
