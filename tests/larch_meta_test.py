"""tools/larch_meta.py 的測試，由 tests/larch-meta.test.ts 呼叫。不連網：抓資料與抓圖都換成假的。"""
import io
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'tools'))
import larch_meta as lm  # noqa: E402
from PIL import Image  # noqa: E402

FIX = ROOT/'tests/fixtures/larch'
fixture = lambda name: json.loads((FIX/name).read_text())


def png(color, size=(1200, 675)):
    out = io.BytesIO()
    Image.new('RGB', size, color).save(out, 'PNG')
    return out.getvalue()


def test_parse_game():
    meta, images = lm.parse_game(fixture('game-heichao.json'), 'x')
    assert meta['source'] == 'game'
    assert meta['author'] == {'name': '林亞澤', 'handle': 'yaze', 'url': 'https://larch.ink/@yaze'}
    assert meta['work'] == {'id': '47b3ce35-19dd-4c62-a71a-386ba4e2f877', 'title': '黑潮之刃',
                            'url': 'https://larch.ink/play/market/47b3ce35-19dd-4c62-a71a-386ba4e2f877'}
    assert meta['tags'][0] == '第五屆創作者挑戰' and meta['genres'] == ['scifi', 'drama', 'romance']
    assert images['cover'].startswith('https://pub-') and images['avatar'].startswith('https://pub-')
    # 包在 {game: ...} 裡也讀得到
    wrapped, _ = lm.parse_game({'game': fixture('game-heichao.json')}, 'x')
    assert wrapped == meta
    # 有自訂網址的作品：作品頁用「代稱/自訂網址」
    meta, _ = lm.parse_game(fixture('game-credo.json'), 'x')
    assert meta['work']['url'] == 'https://larch.ink/play/market/teawithoutsugar/zuihoudeshengzhan'
    # 沒有 genres、封面是站內相對路徑
    meta, images = lm.parse_game(fixture('game-mana.json'), 'x')
    assert meta['genres'] == [] and images['cover'] == 'https://larch.ink/side-scroll/mana-moving-cover.webp'


def test_parse_creator():
    meta, images = lm.parse_creator(fixture('creator-glitch.json'), 'glitch')
    assert meta['source'] == 'creator' and 'work' not in meta
    assert meta['author']['name'] == '格莉奇' and meta['author']['url'] == 'https://larch.ink/@glitch'
    assert meta['author']['headline'].startswith('記憶體只有 4KB')
    assert set(images) == {'avatar', 'banner'}


def make_song(root, credits):
    folder = root/'s1'
    folder.mkdir()
    (folder/'song.json').write_text(json.dumps({'credits': credits}))
    return folder


def test_update_writes_once_and_skips_unchanged():
    with tempfile.TemporaryDirectory() as tmp:
        folder = make_song(Path(tmp), {'author': 'a', 'larchGameId': '47b3ce35-19dd-4c62-a71a-386ba4e2f877'})
        calls = []
        def get_bytes(url):
            calls.append(url)
            return png('red')
        get_json = lambda url: fixture('game-heichao.json')
        changed = lm.update_song(folder, get_json=get_json, get_bytes=get_bytes, log=lambda *_: None)
        assert {p.name for p in changed} == {'larch.json', 'avatar.webp', 'cover.webp'}
        with Image.open(folder/'larch/avatar.webp') as im:
            assert im.format == 'WEBP' and im.size == (128, 128)
        with Image.open(folder/'larch/cover.webp') as im:
            assert im.format == 'WEBP' and im.size == (800, 450)
        meta = json.loads((folder/'larch.json').read_text())
        assert meta['images'] == {'avatar': 'larch/avatar.webp', 'cover': 'larch/cover.webp'}
        # 第二次：內容一樣、圖片網址一樣 → 不改檔、不重抓圖
        calls.clear()
        before = {p: p.stat().st_mtime_ns for p in folder.rglob('*')}
        assert lm.update_song(folder, get_json=get_json, get_bytes=get_bytes, log=lambda *_: None) == []
        assert calls == []
        assert before == {p: p.stat().st_mtime_ns for p in folder.rglob('*')}
        # 作者換了封面（網址變了）→ 只重抓封面
        changed_game = dict(fixture('game-heichao.json'), coverUrl='https://pub-example.r2.dev/new-cover.png')
        changed = lm.update_song(folder, get_json=lambda url: changed_game, get_bytes=lambda url: png('blue'), log=lambda *_: None)
        assert {p.name for p in changed} == {'larch.json', 'cover.webp'}


def test_failures_keep_old_files():
    with tempfile.TemporaryDirectory() as tmp:
        folder = make_song(Path(tmp), {'author': 'a', 'larchCreator': 'glitch'})
        lm.update_song(folder, get_json=lambda url: fixture('creator-glitch.json'), get_bytes=lambda url: png('green'), log=lambda *_: None)
        snapshot = {p: p.read_bytes() for p in folder.rglob('*') if p.is_file()}
        def boom(url):
            raise OSError('網路斷了')
        logs = []
        assert lm.update_song(folder, get_json=boom, get_bytes=boom, log=logs.append) == []
        assert logs and '保留舊檔' in logs[0]
        # 資料抓得到、圖抓不到：舊圖與舊來源保留
        changed_profile = {'profile': dict(fixture('creator-glitch.json')['profile'], bannerUrl='https://pub-example.r2.dev/b2.png')}
        lm.update_song(folder, get_json=lambda url: changed_profile, get_bytes=boom, log=logs.append)
        assert snapshot == {p: p.read_bytes() for p in folder.rglob('*') if p.is_file()}


def test_song_without_larch_fields_untouched():
    with tempfile.TemporaryDirectory() as tmp:
        folder = make_song(Path(tmp), {'author': 'a'})
        def never(url):
            raise AssertionError('不該連網')
        assert lm.update_song(folder, get_json=never, get_bytes=never) == []
        assert not (folder/'larch.json').exists()


def test_repo_larch_files_match_song_settings():
    """repo 裡每首有 Larch 欄位的歌都有 larch.json，且列出的圖都存在。"""
    for song_file in sorted((ROOT/'songs').glob('*/song.json')):
        credits = json.loads(song_file.read_text()).get('credits') or {}
        meta_file = song_file.parent/'larch.json'
        if not (credits.get('larchGameId') or credits.get('larchCreator')):
            continue
        assert meta_file.exists(), meta_file
        meta = json.loads(meta_file.read_text())
        assert meta['source'] == ('game' if credits.get('larchGameId') else 'creator')
        if credits.get('larchGameId'):
            assert meta['work']['id'] == credits['larchGameId']
        for rel in meta['images'].values():
            assert (song_file.parent/rel).is_file(), rel


if __name__ == '__main__':
    for name, fn in list(globals().items()):
        if name.startswith('test_'):
            fn()
            print('通過', name)
