"""由已對齊的歌詞及伴奏分軌建立三種難度（簡單、普通、困難）。"""
import argparse
import json
import subprocess
from pathlib import Path

from drums import detect, snap as quantize
import lang



def lyrics(rows, language='ink'):
    """歌詞音符：角照語言模組的子音表；墨文的 ha 按中央，下一個字畫成孤島。"""
    module = lang.get(language)
    notes = []
    for row in rows:
        syl = row['syl']
        onset = row.get('onset', module.split(syl)[0][1] if language == 'ink' else '')
        ha = language == 'ink' and syl == 'ha'
        note = dict(t=row['t'], lane=module.lane(onset), type='tap', kind='ha' if ha else 'lyric',
                    syl=syl, line=row['line'], phrase=row['phrase'])
        if language != 'ink':
            note['onset'] = onset
        note['_sustain'] = row.get('sustain', not ha and syl.endswith('n'))
        if notes and notes[-1]['kind'] == 'ha':
            note['island'] = True
        notes.append(note)
    return notes


def hard_chart(song, normal, drums, inst):
    BEAT = 60 / song["bpm"]
    HALF, QUARTER = BEAT / 2, BEAT / 4
    def snap(t, offset):
        return quantize(t, offset, HALF)
    notes = [n.copy() for n in normal]
    gaps = list(zip(notes, notes[1:]))
    slides = []

    def slide(t, path, beats):
        slides.append(dict(t=t, lane=path[0], type='slide', kind='inst',
                           path=path, len=round(beats*BEAT, 5)))

    for section in song['sections']:
        if section['kind'] == 'chorus':
            t = snap(section['to'] - BEAT, song['offset'])
            # 起點避開歌詞音符：同時或同一個角相隔不到四分之一拍都往後挪半拍。
            for _ in range(4):
                if not any(abs(t-n['t']) < .01 or (n['lane'] == 0 and abs(t-n['t']) < QUARTER) for n in normal):
                    break
                t = snap(t+HALF, song['offset'])
            slide(t, list(range(8)), 4)

    for i, note in enumerate(notes):
        if not note.get('_sustain'):
            continue
        t = note['t']
        line_end = song['lines'][note['line']]['t1']
        duration = min(line_end - t, 2 * BEAT)
        if i + 1 < len(notes):
            duration = min(duration, notes[i + 1]['t'] - t - QUARTER)
        if duration >= .25:
            note.update(type='hold', len=duration)

    for a, b in gaps:
        length = b['t'] - a['t']
        if length >= 4*BEAT:
            start = snap(a['t']+HALF, song['offset'])
            for t in (start, *(snap(s['t']+s['len']+HALF, song['offset']) for s in slides)):
                if a['t'] < t and t+2*BEAT < b['t'] and all(
                    t+2*BEAT < s['t'] or t > s['t']+s['len'] for s in slides
                ):
                    first = (a['lane']+2) % 8
                    slide(t, [(first+j) % 8 for j in range(3)], 2)
                    break

    notes.extend(slides)
    right = True
    for t in inst:
        gap = next((a for a, b in gaps if b['t']-a['t'] >= 2*BEAT
                    and a['t']+QUARTER < t < b['t']-QUARTER), None)
        if not gap or any(s['t'] - .05 <= t <= s['t']+s['len'] + .05 for s in slides):
            continue
        lane = 1 if right else 7
        if gap['type'] == 'hold' and lane == gap['lane']:
            lane = 2 if right else 6
        notes.append(dict(t=t, lane=lane, type='tap', kind='inst'))
        right = not right

    for i, t in enumerate(drums):
        if not 0 <= t <= song['duration']:
            continue
        nearest = min(notes, key=lambda n: abs(n['t']-t))
        drum = dict(t=t, lane=8, type='tap', kind='drum')
        if abs(nearest['t']-t) <= QUARTER:
            if nearest['lane'] == 8 or 'group' in nearest:
                continue
            drum['t'] = nearest['t']
            drum['group'] = nearest['group'] = f'd{i}'
        notes.append(drum)
    return sorted(notes, key=lambda n: n['t'])


def whole_beat(song, t):
    """這個時間離整拍不到四分之一拍（半拍上的不算）。"""
    phase = (t - song['offset']) * song['bpm'] / 60
    return abs(phase - round(phase)) < .25


def thin_center(song, notes):
    """困難譜的中央 S 只留整拍（玩家試玩回饋：角往外、S 往內，半拍的 S 夾在中間來不及轉換）。"""
    kept = [n.copy() for n in notes if n['kind'] != 'drum' or whole_beat(song, n['t'])]
    size = {}
    for n in kept:
        if 'group' in n:
            size[n['group']] = size.get(n['group'], 0) + 1
    for n in kept:
        if size.get(n.get('group')) == 1:
            del n['group']
    return kept


# 普通譜裡兩個長按或滑動至少相隔幾拍，以及滑動前後至少留幾拍空檔。
MOVE_EVERY = 8
SLIDE_ROOM = 1


def add_moves(song, normal, hard):
    """普通譜從同一首的困難譜借少量長按與三格滑動，讓玩家先習慣困難的玩法（玩家試玩回饋）。

    只借不跟別的音符重疊的：長按在下一顆之前半拍放開，滑動放在歌詞空檔、前後各留一拍。
    兩個之間至少相隔 MOVE_EVERY 拍；沒有同時按，也不加中央 S。重跑結果相同。
    """
    beat = 60 / song['bpm']
    notes = [{k: v for k, v in n.items() if k != 'len'} | {'type': 'tap'} for n in normal if n['type'] != 'slide']
    at = {(n['t'], n['lane']): i for i, n in enumerate(notes)}
    slides = []
    options = [n for n in hard if n['type'] == 'hold' and (n['t'], n['lane']) in at
               or n['type'] == 'slide' and len(n['path']) == 3]
    last = None
    for n in sorted(options, key=lambda n: n['t']):
        if last is not None and n['t'] - last < MOVE_EVERY * beat - .01:
            continue
        before = max((x['t'] for x in notes if x['t'] < n['t']), default=None)
        after = min((x['t'] for x in notes if x['t'] > n['t']), default=song['duration'])
        if n['type'] == 'hold':
            length = round(min(n['len'], after - n['t'] - beat / 2), 5)
            if length < max(.35, .75 * beat):
                continue
            notes[at[n['t'], n['lane']]].update(type='hold', len=length)
        else:
            if before is not None and n['t'] - before < SLIDE_ROOM * beat - .01 or after - n['t'] - n['len'] < SLIDE_ROOM * beat - .01:
                continue
            slides.append({k: v for k, v in n.items() if k != 'group'})
        last = n['t'] + n.get('len', 0)
    return sorted(notes + slides, key=lambda n: n['t'])


def suggest(notes, seconds):
    """建議等級：依音符密度、同時按、長按與滑動估算。"""
    chords = len(notes) - len({n['t'] for n in notes})
    weight = len(notes) + chords + sum({'hold': 1, 'slide': 3}.get(n['type'], 0) for n in notes)
    return max(1, round(2 + 2 * weight / seconds))


EASY_LANES = (0, 2, 4, 6, 8)
EASY_MAX_LEVEL = 3


def easy_lane(lane):
    """八個角兩兩合併成上右下左：W+E→W、D+C→D、X+Z→X、A+Q→A。"""
    return lane if lane == 8 else 2 * (lane // 2)


def easy_chart(song, normal, drums, max_level=EASY_MAX_LEVEL):
    """簡單譜：只用 W、D、X、A 與中央 S，從普通譜抽稀到每拍最多一顆。

    優先留每行第一個音節與拉長的音節；同一個角至少相隔一拍。
    中央 S 只放在歌詞空檔兩拍以上的重拍，兩顆 S 至少相隔兩拍。
    算出來的建議等級超過 max_level 時，先把 S 拉開，再把最短間隔拉長重抽。
    """
    beat = 60 / song['bpm']
    lyric = [n for n in normal if n['kind'] == 'lyric']
    first = set()
    seen = set()
    for n in lyric:
        if n['line'] not in seen:
            seen.add(n['line'])
            first.add(id(n))

    def build(gap, drum_gap):
        spacing = gap * beat - .01
        kept = []

        def fits(t):
            return all(abs(t - k['t']) >= spacing for k in kept)

        ranked = sorted(lyric, key=lambda n: (0 if id(n) in first else 1 if n.get('_sustain') else 2, n['t']))
        for n in ranked:
            if fits(n['t']):
                note = {k: v for k, v in n.items() if k not in ('island', '_sustain', 'type')}
                note['type'] = 'tap'
                note['lane'] = easy_lane(n['lane'])
                kept.append(note)
        times = sorted(n['t'] for n in normal if n['kind'] in ('lyric', 'ha'))
        last_s = None
        for t in sorted(drums):
            if not 0 <= t <= song['duration']:
                continue
            phase = (t - song['offset']) / beat
            if abs(phase - round(phase)) >= .25:
                continue
            before = max((x for x in times if x <= t), default=None)
            after = min((x for x in times if x > t), default=None)
            if before is not None and after is not None and after - before < 2 * beat - .01:
                continue
            if drum_gap is None:
                break
            if last_s is not None and t - last_s < drum_gap * beat - .01:
                continue
            if fits(t):
                kept.append(dict(t=t, lane=8, type='tap', kind='drum'))
                last_s = t
        return sorted(kept, key=lambda n: n['t'])

    # 先保住歌詞的密度：等級超過時先把 S 拉開（2、4、8、16 拍，最後才不放），還是太高才拉長歌詞的間隔。
    # 全曲都沒有 S 時，寧可歌詞再抽稀半拍，也要讓中央出現；真的放不下才不放。
    fallback = None
    for gap in (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8):
        for drum_gap in (2, 4, 8, 16, None):
            notes = build(gap, drum_gap)
            if suggest(notes, song['duration']) > max_level:
                continue
            if any(n['lane'] == 8 for n in notes) or gap >= 1.5:
                return notes if fallback is None or any(n['lane'] == 8 for n in notes) else fallback
            fallback = fallback or notes
            break
    return fallback or notes


def generate(folder, backing, levels=('easy', 'normal', 'hard')):
    song = json.loads((folder/'song.json').read_text())
    offset, drums, inst = detect(backing, song["bpm"])
    if song['offset'] != offset:
        raise ValueError(f'請確認歌曲拍速及第一拍時間（{offset} 秒），再重新對齊')
    language = song.get('language', 'ink')
    normal = lyrics(json.loads((folder/'syllables.json').read_text()), language)
    hard = thin_center(song, hard_chart(song, normal, drums, inst))
    charts = {}
    if 'easy' in levels:
        charts['easy'] = easy_chart(song, normal, drums)
    if 'normal' in levels:
        charts['normal'] = add_moves(song, normal, hard)
    if 'hard' in levels:
        charts['hard'] = hard
    for level, notes in charts.items():
        notes = [{k: v for k, v in n.items() if not k.startswith('_')} for n in notes]
        data = dict(song=song['id'], level=level, notes=notes)
        if language != 'ink':
            data['language'] = language
        (folder/f'{level}.json').write_text(json.dumps(data, indent=2)+'\n')
    validate(folder)


def retune(folder):
    """不需要分軌：從現有的譜直接套用「困難 S 只留整拍、普通借少量長按滑動」，並更新這兩個難度的等級。"""
    song = json.loads((folder/'song.json').read_text())
    read = lambda level: json.loads((folder/f'{level}.json').read_text())
    normal, hard = read('normal'), read('hard')
    hard['notes'] = thin_center(song, hard['notes'])
    normal['notes'] = add_moves(song, normal['notes'], hard['notes'])
    for data in (normal, hard):
        (folder/f"{data['level']}.json").write_text(json.dumps(data, indent=2)+'\n')
        song['charts'][data['level']]['level'] = suggest(data['notes'], song['duration'])
    (folder/'song.json').write_text(json.dumps(song, ensure_ascii=False, indent=2)+'\n')
    validate(folder)


def validate(folder):
    root = Path(__file__).resolve().parents[1]
    subprocess.run([root/'node_modules/.bin/tsx', root/'tools/validate.ts', folder], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--backing', type=Path,
                        default=Path('.stems/htdemucs/finale_A_suno_rec1/no_vocals.wav'))
    parser.add_argument('--only', choices=['easy', 'normal', 'hard'], action='append',
                        help='只重寫指定難度（可重複）；手調過的譜面用它避免被覆寫')
    parser.add_argument('--retune', action='store_true',
                        help='不重新分析伴奏，只把普通與困難譜照現行難度規則調整一次')
    args = parser.parse_args()
    if args.retune:
        retune(args.folder)
        raise SystemExit
    generate(args.folder, args.backing, tuple(args.only or ('easy', 'normal', 'hard')))
