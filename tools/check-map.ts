import { checkMap } from '../src/sim/check.ts'
import { readMap } from './city-files.ts'
let bad = 0
for (const f of process.argv.length > 2 ? process.argv.slice(2) : ['city', 'spectacles']) {
  const r = checkMap(readMap(f))
  console.log(`${f}: ${r.filter(q => q.hard).length} faults, ${r.filter(q => !q.hard).length} hints`)
  for (const q of r) console.log(`  ${q.hard ? 'FAULT' : 'hint '} ${q.text}`)
  bad += r.filter(q => q.hard).length
}
process.exit(bad ? 1 : 0)
