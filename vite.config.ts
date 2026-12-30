import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
// npm run build = the website: a small start file and every model as a file of its own (site/)
const site = process.env.SITE === '1',
  at = (p: string): string => fileURLToPath(new URL(p, import.meta.url))
/** the name of the project stands in one place: city/name.json (the letters of the city itself are buildings of the map) */ const NAME =
  (JSON.parse(readFileSync(at('city/name.json'), 'utf8')) as { name: string }).name
/** the oldest browsers the finished page is written for; without it newer writing gets in, and an iPhone before 16.4 cannot even read the file */
const OLDEST = ['es2022', 'safari15', 'ios15', 'chrome94', 'firefox93']
export default defineConfig({
  base: './',
  publicDir: site ? 'public' : false,
  assetsInclude: [
    '**/*.mesh',
    '**/*.bin',
    '**/blocks/*.far',
    '**/blocks/*.first',
    '**/blocks/*.mid',
    '**/blocks/*.side',
    '**/blocks/*.near',
  ],
  resolve: {
    alias: {
      '#files': at(site ? 'src/files.apart.ts' : 'src/files.inline.ts'),
      '#sounds': at(site ? 'src/sounds.apart.ts' : 'src/sounds.inline.ts'),
    },
  },
  plugins: [
    {
      name: 'name',
      transformIndexHtml: (h: string) => h.replaceAll('%NAME_LARGE%', NAME.toUpperCase()).replaceAll('%NAME%', NAME),
    },
    ...(site ? [] : [viteSingleFile()]),
  ],
  build: site
    ? { target: OLDEST, outDir: 'site', assetsInlineLimit: 0, chunkSizeWarningLimit: 1e5 }
    : { target: OLDEST, assetsInlineLimit: 1e8, chunkSizeWarningLimit: 1e5 },
})
