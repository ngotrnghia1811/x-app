import { defineConfig } from 'vitest/config'

// WHY a fixed folder: the packages of P5.2 run their own tests. The root runs only the tests of scripts/.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
})
