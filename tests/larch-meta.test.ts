import { execFileSync } from 'node:child_process'
import { test } from 'vitest'

test('tools/larch_meta.py：解析 Larch 回應、沒變動不改檔、抓失敗保留舊檔', () => {
  execFileSync('python3', ['tests/larch_meta_test.py'], { stdio: 'pipe' })
}, 30000)
