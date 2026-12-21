import json
import subprocess
from pathlib import Path
import jsonschema

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text())


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n')


def validate(folders):
    if folders:
        subprocess.run([ROOT/'node_modules/.bin/tsx', ROOT/'tools/validate.ts', *folders], check=True)


def check(folder, *, batch=False):
    song = read(folder/'song.json')
    jsonschema.validate(song, read(ROOT/'songs/song.schema.json'))
    if folder.name != song['id']:
        raise ValueError(f'{folder} 與歌曲代號不符')
    if not song['preview']['from'] < song['preview']['to'] <= song['duration']:
        raise ValueError(f'{folder} 試聽區段超出曲長或起訖顛倒')
    for name in (song['audio'], song['cover'], 'thumb.webp', 'energy.json', 'syllables.json'):
        if not (folder/name).stat().st_size:
            raise ValueError(name)
    for key in ('video', 'videoPortrait'):
        if key in song and not (folder/song[key]).is_file():
            raise ValueError(f'{folder} 找不到 {key} 指定的影片 {song[key]}')
    for level, info in song['charts'].items():
        chart = read(folder/info['file'])
        if chart['level'] != level or chart['song'] != song['id'] or not chart['notes']:
            raise ValueError(f'{folder} 的 {level} 譜面為空或歌曲、難度不符')
    if not batch:
        validate([folder])
    return dict({k:v for k,v in song.items() if k!='lines'},dir='songs/'+folder.name)


def build(root):
    index = root/'index.json'
    ids = [s['id'] for s in read(index)] if index.exists() else []
    folders = {p.name for p in root.iterdir() if p.is_dir() and not p.name.startswith('.')}
    if not set(ids).issubset(folders):
        raise ValueError(f'找不到歌曲資料夾：{set(ids)-folders}')
    if len(ids)!=len(set(ids)):
        raise ValueError('歌曲代號重複')
    paths = [root/i for i in ids+sorted(folders-set(ids))]
    entries = [check(path, batch=True) for path in paths]
    validate(paths)
    return entries


if __name__ == '__main__':
    import sys
    index = ROOT/'songs/index.json'
    entries = build(index.parent)
    if '--update' in sys.argv:
        write(index, entries)
    elif entries != read(index):
        raise ValueError('請執行 python3 tools/catalog.py --update')
