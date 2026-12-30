import { defineConfig } from 'vitest/config'
export default defineConfig({
  resolve: {
    alias: {
      '#files': new URL('src/files.apart.ts', import.meta.url).pathname,
      '#sounds': new URL('src/sounds.apart.ts', import.meta.url).pathname,
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60000,
    maxWorkers: 2,
    silent: false,
    disableConsoleIntercept: true,
    reporters: ['verbose'],
  },
})
