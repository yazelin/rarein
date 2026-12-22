# -*- coding: utf-8 -*-
"""把 dist-larch/ 打包成 zip 上傳成 Larch 網頁遊戲，再把作品的遊戲卡指到新的 build。
用法：npm run build:larch && python3 tools/larch/upload.py [--dry]
songs/ 與開場故事的素材 story/ 不進遊戲包，遊戲執行時從 GitHub Pages 讀；上傳前確認 Pages 上每個檔都已就緒。
專案與卡片 id 記在 tools/larch/larch.json；金鑰從 ~/.config/larch/key 讀，只在記憶體。
流程照官方 larch_web_game_spec：開上傳 → 分段 PUT → finish → 查 job → larch_web_game 改卡。"""
import hashlib, io, json, os, sys, time, urllib.error, urllib.parse, urllib.request, zipfile
sys.path.insert(0, os.path.dirname(__file__)); import mcp
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CFG = os.path.join(ROOT, 'tools/larch/larch.json')
cfg = json.load(open(CFG)); P = cfg['projectId']
API = 'https://larch.ink/api/agent'

DIST = os.path.join(ROOT, 'dist-larch')
PAGES = 'https://yazelin.github.io/rarein/'
if not os.path.isdir(DIST): raise SystemExit('先跑 npm run build:larch')
# 整個 songs/ 與 story/ 都從 Pages 讀：本機每個檔在 Pages 上都要回 200、大小相同、有跨網域標頭，不然 Larch 版會缺歌、故事沒聲音。
need = []
for top in ('songs', 'story'):
    for d, _, fs in os.walk(os.path.join(ROOT, top)):
        for f in fs:
            if f.endswith('.bak'): continue
            need.append(os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/'))
def check(rel):
    local = os.path.getsize(os.path.join(ROOT, rel))
    req = urllib.request.Request(PAGES + urllib.parse.quote(rel), method='HEAD', headers={'User-Agent': 'Mozilla/5.0', 'Origin': 'https://larch.ink'})
    try:
        r = urllib.request.urlopen(req, timeout=60)
    except urllib.error.HTTPError as e:
        return f'Pages 還沒有 {rel}（{e.code}）'
    size = int(r.headers.get('Content-Length') or -1)
    # Pages 對文字檔會壓縮，回傳的長度不一定等於原檔，只比對沒壓縮的回應。
    if r.headers.get('Content-Encoding') is None and size != local: return f'Pages 上的 {rel} 跟本機不一樣（{size} ≠ {local}）'
    if r.headers.get('Access-Control-Allow-Origin') != '*': return f'{rel} 沒有跨網域標頭'
from concurrent.futures import ThreadPoolExecutor
bad = [m for m in ThreadPoolExecutor(8).map(check, need) if m]
if bad: raise SystemExit('\n'.join(bad[:10]) + '\n先推 main、等 Pages 部署完再上傳')
print(f'Pages 上 songs/ 與 story/ 的 {len(need)} 個檔都已就緒')

buf = io.BytesIO(); names = []
with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
    for d, _, fs in os.walk(DIST):
        for f in sorted(fs):
            full = os.path.join(d, f); rel = os.path.relpath(full, DIST).replace(os.sep, '/')
            if not rel.isascii(): raise SystemExit('檔名要英數：' + rel)
            names.append(rel); z.write(full, rel)
data = buf.getvalue(); sha = hashlib.sha1(data).hexdigest()
print(f'{len(names)} 個檔，{len(data)} bytes，sha1 {sha[:12]}')
if len(names) > 1000: raise SystemExit('超過 1000 個檔')
if cfg.get('sha') == sha: print('內容沒變，跳過'); raise SystemExit(0)
if '--dry' in sys.argv: raise SystemExit(0)


def rest(method, url, body=None, ctype='application/json'):
    while True:
        req = urllib.request.Request(url, method=method, data=body, headers={'Authorization': 'Bearer ' + mcp.KEY, 'Content-Type': ctype, 'User-Agent': 'Mozilla/5.0'})
        time.sleep(5.5)
        try:
            r = urllib.request.urlopen(req, timeout=300); return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429: time.sleep(int(e.headers.get('Retry-After') or 30)); continue
            txt = e.read()[:400].decode(errors='replace').replace(mcp.KEY, '[x]')
            try: return e.code, json.loads(txt)
            except Exception: return e.code, {'error': txt}


st, up = rest('POST', API + '/web-games/uploads', json.dumps({'projectId': P, 'fileName': 'rarein.zip', 'size': len(data)}).encode())
if st >= 300: raise SystemExit(f'開上傳失敗 {st} {up}')
cb = int(up['chunkBytes']); put = up['putUrl']; fin = up['finishUrl']
put = put if put.startswith('http') else 'https://larch.ink' + put
fin = fin if fin.startswith('http') else 'https://larch.ink' + fin
sent = 0
while sent < len(data):
    st, r = rest('PUT', put + str(sent), data[sent:sent + cb], 'application/octet-stream')
    if st >= 300 and not (isinstance(r, dict) and 'received' in r): raise SystemExit(f'分段失敗 {st} {r}')
    sent = int(r['received']); print(f'  已送 {sent}/{len(data)}', flush=True)
st, r = rest('POST', fin, json.dumps({'projectId': P}).encode())
if st != 202: raise SystemExit(f'送出失敗 {st} {r}')
job = r['jobId']
while True:
    st, j = rest('GET', API + '/web-games/jobs/' + job)
    s = j.get('status') or j.get('state')
    if s == 'ready' or j.get('gameId'): break
    if s == 'failed': raise SystemExit(f"處理失敗 {j.get('code')} {j.get('error')}")
    print('  ', s, j.get('step'), j.get('done'), j.get('total'), flush=True)
for w in j.get('warnings') or []: print('警告：', w)
gid = j['gameId']; print('新 build', gid, {k: j.get(k) for k in ('engine', 'entry', 'bytes', 'files')})

board = mcp.call('larch_get_board', {'projectId': P, 'boardId': cfg['boardId']})
rev = json.loads(board['result']['content'][0]['text'])['revision']
card = {'projectId': P, 'boardId': cfg['boardId'], 'nodeId': cfg['cardId'], 'expectedRevision': rev, 'gameId': gid,
        'summary': '遊戲換成新 build ' + sha[:8]}
if not cfg.get('cardCreated'):
    card.update({'create': True, 'title': '墨律 RaRein', 'position': {'x': 0, 'y': 0}, 'layout': 'fill', 'fullscreen': True,
                 'cover': cfg['cover'], 'showContinue': False, 'showDeviceSwitch': True, 'showClose': True,
                 'allow': {'story': False, 'variables': False, 'items': False, 'ai': False}})
r = mcp.call('larch_web_game', card)
print(r['result']['content'][0]['text'][:600])
if r['result'].get('isError'): raise SystemExit(1)
cfg.update({'gameId': gid, 'sha': sha, 'cardCreated': True}); json.dump(cfg, open(CFG, 'w'), ensure_ascii=False, indent=1)
