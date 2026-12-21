"""將歌詞依序配到人聲起音，缺音處保留待聽校的標記。"""
import argparse
import json
import subprocess
from pathlib import Path

from drums import peaks, snap


def match(candidates, count, start, end, offset, half):
    times = []
    for t, strength in sorted(candidates, key=lambda p: -p[1]):
        if strength >= .16 and all(abs(t-u) >= .21 for u in times):
            times.append(t)
    found = len(times)
    matched = {t: True for t in times[:count]}
    while len(matched) < count:
        # 在最空的拍點插入，兩端各預留一個音節的間距。
        spacing = max(half, (end-start-.3) / count)
        anchors = [start-spacing, *matched, end]
        grid = [snap(start+i*half, offset, half) for i in range(int((end-start)/half)+2)]
        options = [t for t in grid if start <= t <= end and
                   all(abs(t-u) >= .1 for u in matched)]
        t = max(options, key=lambda t: min(abs(t-u) for u in anchors))
        matched[t] = False
    return found, sorted(matched.items())


def align(song, vocals):
    hits = peaks(vocals)
    result = []
    for i, line in enumerate(song['lines']):
        words = [(j, s) for j, part in enumerate(line['say'].split(','))
                 for s in part.split()]
        start = line['t0'] - .15
        if result:
            start = max(start, result[-1]['t'] + .1)
        end = line['t1'] + .15
        candidates = [(t, v) for t, v in hits if start <= t <= end]
        found, pairs = match(candidates, len(words), start, end, song["offset"], 30 / song["bpm"])
        print(f'{i+1:02}　{found}／{len(words)}　補 {max(0,len(words)-found)}')
        for (phrase, syl), (t, heard) in zip(words, pairs):
            result.append(dict(line=i, phrase=phrase, syl=syl, t=t, heard=heard))
    for row in result:
        if not row['heard']:
            print('待聽', row['line']+1, row['syl'], row['t'])
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('wav', type=Path)
    parser.add_argument('song', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--vocals', type=Path)
    args = parser.parse_args()
    if not args.vocals:
        subprocess.run([Path.home()/'.cache/rarein-tools/bin/python', '-m', 'demucs',
                        '--two-stems', 'vocals', '-n', 'htdemucs', '-o', '.stems',
                        args.wav], check=True)
        args.vocals = Path('.stems/htdemucs')/args.wav.stem/'vocals.wav'
    rows = align(json.loads(args.song.read_text()), args.vocals)
    args.out.write_text(json.dumps(rows, indent=2)+'\n')
