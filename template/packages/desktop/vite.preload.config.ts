import { defineConfig } from 'vite'

// Adapted from x-habit packages/desktop/vite.preload.config.ts. The sandbox needs one CommonJS preload file.
export default defineConfig({
  build: {
    ssr: 'src/preload/preload.ts',
    outDir: 'dist/preload',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rolldownOptions: {
      external: ['electron'],
      output: { entryFileNames: 'preload.cjs', format: 'cjs' },
    },
  },
  ssr: { noExternal: true },
})
