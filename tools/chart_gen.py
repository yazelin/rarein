"""由已對齊的歌詞及伴奏分軌建立兩種難度。"""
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


def generate(folder, backing):
    song = json.loads((folder/'song.json').read_text())
    offset, drums, inst = detect(backing, song["bpm"])
    if song['offset'] != offset:
        raise ValueError(f'請確認歌曲拍速及第一拍時間（{offset} 秒），再重新對齊')
    language = song.get('language', 'ink')
    normal = lyrics(json.loads((folder/'syllables.json').read_text()), language)
    hard = hard_chart(song, normal, drums, inst)
    for level, notes in [('normal', normal), ('hard', hard)]:
        notes = [{k: v for k, v in n.items() if not k.startswith('_')} for n in notes]
        data = dict(song=song['id'], level=level, notes=notes)
        if language != 'ink':
            data['language'] = language
        (folder/f'{level}.json').write_text(json.dumps(data, indent=2)+'\n')
    root = Path(__file__).resolve().parents[1]
    subprocess.run([root/'node_modules/.bin/tsx', root/'tools/validate.ts', folder], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder', type=Path)
    parser.add_argument('--backing', type=Path,
                        default=Path('.stems/htdemucs/finale_A_suno_rec1/no_vocals.wav'))
    args = parser.parse_args()
    generate(args.folder, args.backing)
