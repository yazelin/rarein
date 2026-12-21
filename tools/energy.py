"""從歌曲與分軌算出畫面連動用的能量資料 songs/<id>/energy.json。

用法：python3 -B tools/energy.py songs/heichao .stems/htdemucs/finale_A_suno_rec1
輸出每 1/60 秒的低頻、全頻、人聲能量（0 到 1）、鼓點時刻與強度、段落表。
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from drums import peaks  # noqa: E402

SR, FPS = 22050, 60


def load(path):
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1',
                                   '-ar', str(SR), '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4')


def envelope(x, low=False):
    hop, size = SR // FPS, 2048
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, (size // 2, size)), size)[::hop][:len(x) // hop]
    spectrum = abs(np.fft.rfft(frames * np.hanning(size), axis=1))
    if low:
        spectrum = spectrum[:, np.fft.rfftfreq(size, 1 / SR) < 180]
    e = np.log1p(spectrum.sum(1) * (8 if low else 2))
    lo, hi = np.percentile(e, 5), np.percentile(e, 99)
    return np.convolve(np.clip((e - lo) / (hi - lo), 0, 1), np.ones(3) / 3, 'same')


def sections(song):
    """歌曲資料只標主要段落，這裡補上前奏、間奏與尾聲，畫面才知道哪裡該安靜。"""
    out, cur = [], 0.0
    for s in song['sections']:
        if s['from'] - cur > 1:
            out.append({'from': round(cur, 2), 'to': s['from'], 'kind': 'intro' if cur == 0 else 'interlude'})
        out.append(dict(s))
        cur = s['to']
    if song['duration'] - cur > 1:
        out.append({'from': cur, 'to': round(song['duration'], 2), 'kind': 'outro'})
    return out


def main(song_dir, stems):
    song_dir, stems = Path(song_dir), Path(stems)
    song = json.loads((song_dir / 'song.json').read_text())
    low, full, vocal = (envelope(load(stems / 'no_vocals.wav'), True),
                        envelope(load(song_dir / song['audio'])), envelope(load(stems / 'vocals.wav')))
    n = min(len(low), len(full), len(vocal))
    drums = [[t, round(v, 3)] for t, v in peaks(stems / 'no_vocals.wav', low=True) if v > .25]
    data = {'fps': FPS, 'bpm': song['bpm'], 'offset': song['offset'], 'duration': song['duration'],
            'low': [round(float(v), 2) for v in low[:n]], 'full': [round(float(v), 2) for v in full[:n]],
            'vocal': [round(float(v), 2) for v in vocal[:n]], 'drums': drums, 'sections': sections(song)}
    (song_dir / 'energy.json').write_text(json.dumps(data, separators=(',', ':')))
    print(song_dir / 'energy.json', n, '格', len(drums), '鼓點')


if __name__ == '__main__':
    main(*sys.argv[1:3])
