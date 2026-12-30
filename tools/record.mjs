// Needs Playwright, which is not a dependency of the project: npm i playwright
// node tools/record.mjs <outdir> <hash: reel|intro|tour&view=film|...> WxH fps [seconds] [start second]   Numbered pictures (00001.png ...) of the built page with a fixed time step.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright'),
  [, , dir, hash = 'reel', size = '1920x1080', fps = '30', sec = '0', from = '0'] = process.argv,
  [W, H] = size.split('x').map(Number)
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  }),
  p = await b.newPage({ viewport: { width: W, height: H } })
await p.goto(`${new URL('../dist/index.html', import.meta.url).href}#${hash}&record=${fps}`)
await p.waitForFunction('window.ready')
const n = Math.round(
  (+sec || (hash.startsWith('reel') ? await p.evaluate('window.reelLength') : hash.startsWith('intro') ? 16 : 30)) *
    +fps,
)
await p.evaluate('for (let i = 0; i < 30; i++) city.picture(0)')
if (+from) await p.evaluate(`city.forward(${from})`)
for (let i = 1; i <= n; i++) {
  await p.evaluate('window.frame()')
  await p.screenshot({ path: `${dir}/${String(i).padStart(5, '0')}.png` })
}
console.log(`${n} pictures in ${dir}`)
await b.close()
