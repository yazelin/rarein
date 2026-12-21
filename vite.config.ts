import { saveChart } from './vite-plugin-save-chart'
import { cpSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  plugins: [
    saveChart(),
    {
      name: 'copy-songs',
      writeBundle({ dir }) {
        cpSync('songs', dir + '/songs', { recursive: true, filter: (path) => !path.endsWith('.bak') })
      },
    },
  ],
})
