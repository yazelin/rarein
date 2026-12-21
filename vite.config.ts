import { cpSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [{ name: 'copy-songs', writeBundle({ dir }) {
    cpSync('songs', dir + '/songs', { recursive: true })
  } }],
})
