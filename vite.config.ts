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
        // Larch 版（設了 VITE_MEDIA_BASE）不放 songs/，執行時整個從 GitHub Pages 讀。
        if (process.env.VITE_MEDIA_BASE) return
        cpSync('songs', dir + '/songs', { recursive: true, filter: (path) => !path.endsWith('.bak') })
      },
    },
  ],
})
