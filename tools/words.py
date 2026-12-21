"""把 words.json（歌詞行＋逐字時間）變成逐音節的 syllables.json，給中文、法文等非墨文歌用。

每一行的音節文字與子音照 lines 的歌詞（語言模組切音節），時間照 words：
1. 用讀音比對歌詞音節與辨識出的字（同音錯字、等長的錯字段一對一），對上的拿辨識時間；
2. 對不上的音節在前後已知時間之間平均排；整行都沒有辨識時間的（手標的行），照人聲起音排；
3. 辨識的逐字時間常整體偏晚（whisper 約 0.13～0.15 秒），先找出讓最多音節貼近人聲起音的整體位移（±0.3 秒）
   套上，再把每個音節靠到 ±70 毫秒內最近的人聲起音，對不上就標成待聽；
4. 沒對上起音、又落在人聲靜音裡的音節，挪到後面最近的人聲起音；
5. 照順序排開，兩個音節至少相隔 0.1 秒，譜面不會疊在一起。
lines 標 "notes": false 的行（笑聲等）不出音符。
"""
import difflib

import numpy as np

import lang
from align import match
from drums import peaks

SNAP = .07
FLOOR = .04
GAP = .1


def word_syllables(module, words, t0, t1):
    out = []
    for a, b, text in words:
        if not (t0 - .25 <= a < t1 + .25):
            continue
        parts = module.split(text)
        for k, part in enumerate(parts):
            out.append((a + k * (b - a) / len(parts), module.key(part[0])))
    return out


def line_times(module, line, words, onsets, song):
    sylls = module.split(line['text'])
    heard = word_syllables(module, words, line['t0'], line['t1'])
    times = [None] * len(sylls)
    if heard:
        a = [module.key(s[0]) for s in sylls]
        b = [k for _, k in heard]
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
            if op == 'equal' or (op == 'replace' and i2 - i1 == j2 - j1):
                for i, j in zip(range(i1, i2), range(j1, j2)):
                    times[i] = heard[j][0]
    else:
        # 手標的行：照人聲起音排（與墨文歌的對齊同一套做法）。
        candidates = [(t, v) for t, v in onsets if line['t0'] - .1 <= t <= line['t1']]
        _, pairs = match(candidates, len(sylls), line['t0'], line['t1'], song['offset'], 30 / song['bpm'])
        return sylls, [t for t, _ in pairs], [h for _, h in pairs]
    known = [i for i, t in enumerate(times) if t is not None]
    for i, t in enumerate(times):
        if t is None:
            before = max((k for k in known if k < i), default=None)
            after = min((k for k in known if k > i), default=None)
            ta = times[before] if before is not None else line['t0']
            tb = times[after] if after is not None else line['t1']
            ia = before if before is not None else -1
            ib = after if after is not None else len(sylls)
            times[i] = ta + (tb - ta) * (i - ia) / (ib - ia)
    return sylls, times, [i in known for i in range(len(sylls))]


def loudness(wav):
    """人聲分軌每 10 毫秒的音量（dB）。"""
    import subprocess
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(wav), '-ac', '1', '-ar', '16000',
                                   '-f', 'f32le', '-'])
    x = np.frombuffer(raw, '<f4')
    frames = x[:len(x) // 160 * 160].reshape(-1, 160)
    return 20 * np.log10(np.sqrt((frames ** 2).mean(1)) + 1e-6)


def quiet_at(level, t):
    i = int(t * 100)
    return level[max(0, i - 2):i + 4].max() if i < len(level) else -120


def shift_of(words, onset_times):
    """辨識時間整體要平移多少秒，最多音節離人聲起音 40 毫秒內。"""
    on = np.array(onset_times)
    starts = np.array([w[0] for w in words])
    if not len(on) or not len(starts):
        return 0.0
    best = (0, 0.0)
    for d in np.arange(-.3, .301, .01):
        x = starts + d
        i = np.searchsorted(on, x).clip(1, len(on) - 1)
        hit = np.mean(np.minimum(abs(on[i] - x), abs(on[i - 1] - x)) < .04)
        if hit > best[0] + 1e-9 or (abs(hit - best[0]) < 1e-9 and abs(d) < abs(best[1])):
            best = (hit, round(float(d), 2))
    return best[1]


def build(song, data, vocals):
    module = lang.get(data['language'])
    # 人聲起音只取真的有聲音的（分軌在靜音段也會有雜訊起伏）。
    level = loudness(vocals)
    floor = np.percentile(level, 60) - 25
    onsets = [(t, v) for t, v in peaks(vocals, floor=FLOOR) if quiet_at(level, t + .05) > floor]
    onset_times = [t for t, _ in onsets]
    shift = shift_of(data['words'], onset_times)
    print('辨識時間整體位移', shift, '秒')
    data = dict(data, words=[[a + shift, b + shift, t] for a, b, t in data['words']])
    rows = []
    for li, line in enumerate(data['lines']):
        if line.get('notes', True) is False:
            continue
        sylls, times, matched = line_times(module, line, data['words'], onsets, song)
        for (syl, onset, sustain, _), t, ok in zip(sylls, times, matched):
            near = min(onset_times, key=lambda o: abs(o - t), default=None)
            snapped = near is not None and abs(near - t) <= SNAP
            rows.append(dict(line=li, phrase=0, syl=syl, onset=onset, sustain=sustain,
                             t=round(near if snapped else t, 4), heard=bool(ok and snapped)))
    # 還落在人聲靜音裡的音節（辨識把行首提早了）：挪到後面最近的人聲起音；
    # 後面的音節如果因此擠在一起，依序往後挪到各自下一個起音（辨識整句早了一個字的情況）。
    voiced = onset_times
    rows.sort(key=lambda r: (r['t'], r['line']))
    for i, row in enumerate(rows):
        if quiet_at(level, row['t']) > floor:
            continue
        later = [o for o in voiced if row['t'] < o <= row['t'] + 1.5]
        if not later:
            continue
        row['t'] = round(later[0], 4)
        for prev, nxt in zip(rows[i:], rows[i + 1:]):
            if nxt['t'] >= prev['t'] + GAP:
                break
            after = [o for o in voiced if prev['t'] + GAP <= o <= nxt['t'] + .6]
            nxt['t'] = round(after[0] if after else prev['t'] + GAP, 4)
    rows.sort(key=lambda r: (r['t'], r['line']))
    for prev, row in zip(rows, rows[1:]):
        if row['t'] < prev['t'] + GAP:
            row['t'] = round(prev['t'] + GAP, 4)
    for row in rows:
        if not row['heard']:
            print('待聽', row['line'] + 1, row['syl'], row['t'])
    return rows


def song_lines(data):
    module = lang.get(data['language'])
    out = []
    for line in data['lines']:
        say = ' '.join(s[0] for s in module.split(line['text'])) or line['text']
        row = dict(t0=line['t0'], t1=line['t1'], text=line['text'], say=say)
        if line.get('translation'):
            row['translation'] = line['translation']
        if line.get('notes', True) is False:
            row['notes'] = False
        out.append(row)
    return out
