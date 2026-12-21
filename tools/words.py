"""把 words.json（歌詞行＋逐字時間）變成逐音節的 syllables.json，給中文、法文等非墨文歌用。

每一行的音節文字與子音照 lines 的歌詞（語言模組切音節），時間的估計依序取：
1. 有 lines[].ctc（tools/ctc_align.py 用歌詞對聲音做的強制對齊）就用它；
2. 否則用讀音比對歌詞音節與辨識出的字（同音錯字、等長的錯字段一對一），拿辨識時間，
   並照附近 8 秒的字各自估一個位移（whisper 的誤差隨段落變，約晚 0.1～0.15 秒）；對不上的音節在前後之間內插；
3. 整行都沒有時間的（手標的行），照人聲起音排。
接著用單調動態規劃把每個音節吸附到人聲起音（vocal_onsets，抽查也用同一個定義）：
照順序、一個起音只給一個音節、前後至少相隔 0.1 秒，總偏移最小；附近沒有起音就保留估計時間。
沒吸附到起音、或沒有辨識／對齊時間的音節標成待聽。lines 標 "notes": false 的行（笑聲等）不出音符。
"""
import difflib

import numpy as np

import lang
from align import match
from drums import peaks

FLOOR = .04
GAP = .1


def word_syllables(module, words, t0, t1):
    out = []
    for a, b, text in words:
        if not (t0 - .25 <= a < t1 + .25):
            continue
        parts = module.split(text)
        for k, part in enumerate(parts):
            out.append((a + k * (b - a) / len(parts), module.key(part[0]), k == 0))
    return out


def line_times(module, line, words, onsets, song):
    sylls = module.split(line['text'])
    heard = word_syllables(module, words, line['t0'], line['t1'])
    times = [None] * len(sylls)
    ctc = line.get('ctc')
    if ctc and len(ctc) == len(sylls):
        # 強制對齊的逐音節時間（tools/ctc_align.py）：直接當估計時間，缺的照前後內插。
        times = list(ctc)
        starts = {i for i, t in enumerate(times) if t is not None}
    elif heard:
        a = [module.key(s[0]) for s in sylls]
        b = [k for _, k, _ in heard]
        starts = set()
        for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
            if op == 'equal' or (op == 'replace' and i2 - i1 == j2 - j1):
                for i, j in zip(range(i1, i2), range(j1, j2)):
                    times[i] = heard[j][0]
                    if heard[j][2]:
                        starts.add(i)
    else:
        # 手標的行：照人聲起音排（與墨文歌的對齊同一套做法）。
        candidates = [(t, v) for t, v in onsets if line['t0'] - .1 <= t <= line['t1']]
        _, pairs = match(candidates, len(sylls), line['t0'], line['t1'], song['offset'], 30 / song['bpm'])
        return sylls, [t for t, _ in pairs], [h for _, h in pairs], set(), True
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
    return sylls, times, [i in known for i in range(len(sylls))], starts, False


def loudness(wav):
    """人聲分軌每 10 毫秒的音量（dB，20 毫秒窗）。"""
    import subprocess
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(wav), '-ac', '1', '-ar', '16000',
                                   '-f', 'f32le', '-'])
    x = np.frombuffer(raw, '<f4')
    n = len(x) // 160 - 1
    frames = np.stack([x[:n * 160], x[160:(n + 1) * 160]]).reshape(2, n, 160)
    return 20 * np.log10(np.sqrt((frames ** 2).mean((0, 2))) + 1e-6)


def quiet_at(level, t):
    i = int(t * 100)
    return level[max(0, i - 2):i + 4].max() if i < len(level) else -120


RISE = 6.0


def vocal_onsets(wav=None, level=None, rise=RISE):
    """人聲起音的唯一定義（對時、待聽判定、抽查都用這個）：
    人聲分軌 30 毫秒內音量上升超過 rise dB、是前後 30 毫秒內上升最多的一格，而且起音後確實有聲音。"""
    if level is None:
        level = loudness(wav)
    floor = np.percentile(level, 60) - 25
    d = level[3:] - level[:-3]
    out = []
    for k in range(3, len(d) - 3):
        if d[k] > rise and d[k] == d[k - 3:k + 4].max() and d[k] > d[k - 3:k].max() and quiet_at(level, (k + 1) / 100 + .05) > floor:
            out.append(round((k + 1) / 100, 2))
    return np.array(out)


def hit_rate(times, onsets, tol=.05):
    """音符離最近人聲起音 tol 秒內的比例。"""
    times = np.asarray(times, float)
    if not len(times) or not len(onsets):
        return 0.0
    i = np.searchsorted(onsets, times).clip(1, len(onsets) - 1)
    near = np.minimum(abs(onsets[i] - times), abs(onsets[i - 1] - times))
    return float(np.mean(near < tol))


def local_shifts(words, onsets, centers, span=8.0, limit=.3):
    """每個時間點附近（前後 span 秒）辨識字的開頭各自要平移多少，最多字開頭離人聲起音 40 毫秒內。
    whisper 的誤差隨段落變，單一全曲位移只補得到平均。字太少的地方用全曲位移。"""
    starts = np.array([w[0] for w in words])
    grid = np.arange(-limit, limit + .001, .01)

    def best(xs):
        if not len(xs):
            return None
        hits = np.array([hit_rate(xs + d, onsets, .04) for d in grid])
        top = hits.max()
        return round(float(min(grid[hits >= top - 1e-9], key=abs)), 2)

    whole = best(starts) or 0.0
    out = []
    for c in centers:
        near = starts[abs(starts - c) <= span]
        out.append(best(near) if len(near) >= 6 else whole)
    return whole, out


def assign(rows, onsets, gap=None):
    """單調動態規劃：照順序替每個音節選一個人聲起音（或保留估計時間），
    起音不重複、前後至少相隔 gap，總成本最小。成本＝離估計時間多遠；辨識字開頭的估計較可信，內插的放寬。
    """
    gap = GAP if gap is None else gap
    free_cost = .16
    n = len(rows)
    states = []  # 每個音節：[(時間, 是否吸附, 累積成本, 前一個狀態)]
    for i, row in enumerate(rows):
        e, trust = row['t'], row['_trust']
        width = .25 if trust else .45
        weight = 1.0 if trust else .5
        lo, hi = np.searchsorted(onsets, [e - width, e + width])
        options = [(float(o), True, weight * abs(o - e)) for o in onsets[lo:hi]]
        cur = []
        prev = states[-1] if states else [(-1e9, False, 0.0, None)]
        for t, snapped, cost in options:
            best = None
            for k, (pt, _, pc, _) in enumerate(prev):
                if t >= pt + gap - 1e-6 and (best is None or pc < best[0]):
                    best = (pc, k)
            if best:
                cur.append((t, True, best[0] + cost, best[1]))
        # 不吸附：保留估計時間（必要時往後讓出間距）。
        k = min(range(len(prev)), key=lambda k: prev[k][2] + max(0, prev[k][0] + gap - e))
        t = max(e, prev[k][0] + gap)
        cur.append((t, False, prev[k][2] + free_cost + (t - e), k))
        states.append(cur)
    k = min(range(len(states[-1])), key=lambda k: states[-1][k][2]) if states else None
    for i in range(n - 1, -1, -1):
        t, snapped, _, back = states[i][k]
        rows[i]['t'] = round(t, 4)
        rows[i]['_snapped'] = snapped
        k = back
    return rows


def build(song, data, vocals):
    module = lang.get(data['language'])
    level = loudness(vocals)
    onsets = vocal_onsets(level=level)
    peak_onsets = [(t, v) for t, v in peaks(vocals, floor=FLOOR)]
    lines = data['lines']
    whole, shifts = local_shifts(data['words'], onsets, [(l['t0'] + l['t1']) / 2 for l in lines])
    print('辨識時間位移：全曲', whole, '秒；各行', min(shifts, default=0), '～', max(shifts, default=0), '秒')
    rows = []
    for li, line in enumerate(lines):
        if line.get('notes', True) is False:
            continue
        d = shifts[li]
        words = [[a + d, b + d, t] for a, b, t in data['words']]
        sylls, times, matched, starts, manual = line_times(module, line, words, peak_onsets, song)
        for k, ((syl, onset, sustain, _), t, ok) in enumerate(zip(sylls, times, matched)):
            rows.append(dict(line=li, phrase=0, syl=syl, onset=onset, sustain=sustain, t=t,
                             _ok=ok or manual, _trust=bool(ok and k in starts)))
    rows.sort(key=lambda r: (lines[r['line']]['t0'], r['line']))
    assign(rows, onsets)
    for row in rows:
        row['heard'] = bool(row.pop('_ok') and row.pop('_snapped'))
        row.pop('_trust', None)
        row.pop('_snapped', None)
        if not row['heard']:
            print('待聽', row['line'] + 1, row['syl'], row['t'])
    rate = hit_rate([r['t'] for r in rows], onsets)
    print(f'{len(rows)} 個音節，{rate * 100:.0f}% 離人聲起音 50 毫秒內')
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
