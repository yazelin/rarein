#!/usr/bin/env python3
"""從 Larch 抓收錄曲目的作者與作品資料，存成 songs/<代號>/larch.json 與 larch/ 底下的圖。

每首歌的 song.json 在 credits 寫 larchGameId（商店作品編號）或 larchCreator（作者代稱）。
只用 GET 讀公開端點；Larch 對帶別站 Origin 的請求回 403，所以在建置或排程時抓好存進 repo。
內容沒變就不改檔；抓失敗時保留舊檔、照常結束（退出碼 0），不讓建置失敗。
"""
import argparse
import io
import json
import sys
import urllib.request
from pathlib import Path
from urllib.parse import quote, urljoin

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://larch.ink'
AGENT = 'rarein-larch-meta (+https://github.com/yazelin/rarein)'
AVATAR_SIZE = 128   # 收錄頁頭像顯示 40～64px，存 128 給高解析螢幕
COVER_WIDTH = 800   # 收錄頁卡片寬約 340～400px，存兩倍


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': AGENT, 'Accept': '*/*'})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def fetch_json(url):
    return json.loads(fetch(url))


def absolute(url):
    return urljoin(SITE + '/', url) if url else None


def author_url(handle):
    return f'{SITE}/@{handle}'


def parse_game(raw, game_id):
    """商店作品端點的回應 → larch.json 內容（圖片另外處理）。回應可能包在 {game: {...}} 裡。"""
    game = raw.get('game', raw)
    handle = game.get('authorHandle')
    slug = game.get('customSlug')
    work_url = f'{SITE}/play/market/{handle}/{quote(slug)}' if handle and slug else f'{SITE}/play/market/{game.get("id") or game_id}'
    author = {'name': game.get('authorName') or handle or '', 'handle': handle}
    if handle:
        author['url'] = author_url(handle)
    return {
        'source': 'game',
        'author': author,
        'work': {'id': game.get('id') or game_id, 'title': game.get('title') or '', 'url': work_url},
        'tags': [t for t in (game.get('tags') or []) if isinstance(t, str) and t],
        'genres': [g for g in (game.get('genres') or []) if isinstance(g, str) and g],
        'updatedAt': game.get('updatedAt'),
    }, {'avatar': absolute(game.get('authorAvatar')), 'cover': absolute(game.get('coverUrl'))}


def parse_creator(raw, handle):
    """作者頁端點的回應 → larch.json 內容。只有作者、沒有作品；橫幅當卡片底圖。"""
    profile = raw.get('profile', raw)
    handle = profile.get('handle') or handle
    author = {'name': profile.get('name') or handle, 'handle': handle, 'url': author_url(handle)}
    if profile.get('headline'):
        author['headline'] = profile['headline']
    return {
        'source': 'creator',
        'author': author,
        'tags': [],
        'genres': [],
        'updatedAt': profile.get('updatedAt'),
    }, {'avatar': absolute(profile.get('avatarUrl')), 'banner': absolute(profile.get('bannerUrl'))}


def to_webp(data, kind):
    from PIL import Image, ImageOps
    image = Image.open(io.BytesIO(data))
    image = ImageOps.exif_transpose(image)
    image = image.convert('RGBA' if image.mode in ('RGBA', 'LA', 'P') else 'RGB')
    if kind == 'avatar':
        image = ImageOps.fit(image, (AVATAR_SIZE, AVATAR_SIZE), Image.LANCZOS)
        quality = 82
    else:
        if image.width > COVER_WIDTH:
            image = image.resize((COVER_WIDTH, round(image.height * COVER_WIDTH / image.width)), Image.LANCZOS)
        quality = 74
    out = io.BytesIO()
    image.save(out, 'WEBP', quality=quality, method=6)
    return out.getvalue()


def write_if_changed(path, data):
    if path.exists() and path.read_bytes() == data:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return True


def dump(meta):
    return (json.dumps(meta, ensure_ascii=False, indent=2) + '\n').encode()


def update_song(folder, *, get_json=fetch_json, get_bytes=fetch, log=print):
    """更新一首歌。回傳改動過的檔案路徑；沒設定 Larch 欄位或抓失敗時回傳空串列。"""
    credits = json.loads((folder/'song.json').read_text()).get('credits') or {}
    target = folder/'larch.json'
    old = json.loads(target.read_text()) if target.exists() else {}
    try:
        if credits.get('larchGameId'):
            game_id = credits['larchGameId']
            meta, images = parse_game(get_json(f'{SITE}/api/marketplace/{game_id}'), game_id)
        elif credits.get('larchCreator'):
            handle = credits['larchCreator']
            meta, images = parse_creator(get_json(f'{SITE}/api/creators/{quote(handle)}'), handle)
        else:
            return []
    except Exception as error:  # 網路、格式錯誤：保留舊檔
        log(f'{folder.name}：抓不到 Larch 資料，保留舊檔（{error}）')
        return []

    changed = []
    meta['images'], meta['imageSources'] = {}, {}
    old_sources = old.get('imageSources', {})
    for kind, src in images.items():
        path = folder/'larch'/f'{kind}.webp'
        rel = f'larch/{kind}.webp'
        if not src:
            continue
        if src == old_sources.get(kind) and path.exists():  # 作者換圖時網址會變；網址沒變就不重抓
            meta['images'][kind], meta['imageSources'][kind] = rel, src
            continue
        try:
            if write_if_changed(path, to_webp(get_bytes(src), kind)):
                changed.append(path)
            meta['images'][kind], meta['imageSources'][kind] = rel, src
        except Exception as error:
            log(f'{folder.name}：{kind} 圖抓不到或轉不了，保留舊圖（{error}）')
            if path.exists() and kind in old.get('images', {}):
                meta['images'][kind], meta['imageSources'][kind] = rel, old_sources.get(kind)
    if write_if_changed(target, dump(meta)):
        changed.append(target)
    return changed


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('ids', nargs='*', help='只更新這幾首（歌曲代號）；不寫就全部')
    parser.add_argument('--root', type=Path, default=ROOT/'songs')
    args = parser.parse_args(argv)
    folders = [args.root/i for i in args.ids] if args.ids else sorted(p for p in args.root.iterdir() if (p/'song.json').is_file())
    changed = []
    for folder in folders:
        files = update_song(folder)
        changed += files
        print(f'{folder.name}：' + ('、'.join(str(f.relative_to(folder)) for f in files) + ' 已更新' if files else '沒有變動'))
    print(f'共 {len(changed)} 個檔案有變動')
    return 0


if __name__ == '__main__':
    sys.exit(main())
