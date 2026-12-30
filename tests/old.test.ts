import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { corners } from '../src/old.ts'
test('round corners for browsers without them: four arcs, never rounder than the box', () => {
  const did: number[][] = []
  const pen = {
    moveTo: (...a: number[]) => void did.push(a),
    arcTo: (...a: number[]) => void did.push(a),
    closePath: () => void did.push([]),
  }
  corners.call(pen as never, 0, 0, 10, 4, 8)
  expect(did).toHaveLength(6)
  expect(did.slice(1, 5).every(a => a[4] === 2)).toBe(true)
})
test('the page is built for iPhones from iOS 15, and the missing parts are put in first', () => {
  expect(readFileSync('vite.config.ts', 'utf8')).toMatch(/OLDEST = .*'ios15'/)
  expect(readFileSync('src/main.ts', 'utf8').startsWith("import './old.ts'")).toBe(true)
})
