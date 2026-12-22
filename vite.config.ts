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
        // Larch 版（設了 VITE_MEDIA_BASE）不放音檔與影片，執行時從 GitHub Pages 讀。
        const remote = process.env.VITE_MEDIA_BASE ? ['.mp3', '.mp4'] : []
        cpSync('songs', dir + '/songs', { recursive: true, filter: (path) => !path.endsWith('.bak') && !remote.some(ext => path.endsWith(ext)) })
      },
    },
  ],
})
