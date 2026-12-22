#!/usr/bin/env python3
"""把歌詞辨識稿（whisper 逐字時間）整理成收歌用的 words.json，可配正式歌詞或對好時的 LRC。

words.json 格式：
  {"language": "zh", "verified": true,
   "lines": [{"t0": 秒, "t1": 秒, "text": "一行歌詞"}],
   "words": [[開始秒, 結束秒, "唱出的字或詞"], ...],
   "sections": [{"from": 秒, "to": 秒, "kind": "chorus"}]}     ← 只有正式歌詞標了段落時才有
lines 是顯示（或待校對）的歌詞行；words 只用來抓每個音節的時間，音節文字與子音一律以 lines 為準。
lines 可帶 "translation"（逐行翻譯，配 --translation），遊戲在歌詞下方顯示。
lines 加 "notes": false 的行照樣顯示，但不出音符（笑聲、口白雜音）。

三種來源：
  1. 只有辨識稿：行與字都用辨識結果（中文轉正體），歌詞未校對，可輸出待校對稿 --proof。
     tools/asr_lyrics.py asr.json --out words.json --language zh --drop '李宗盛|Zither Harp' --proof 稿.md
  2. 有正式歌詞（--text）：辨識稿只拿時間。每段辨識結果用讀音比對，找出唱的是正式歌詞的哪一行
     （重複唱的副歌、和聲回音都會各自對到），顯示正式歌詞的字。[Chorus] 這類方括號行是段落標記，
     不是唱詞，用來產生 sections。
     tools/asr_lyrics.py asr.json --out words.json --language fr --text lyrics.txt
  3. 對好時的 LRC（--lrc）：行與時間照 LRC，配逐字時間檔（[[開始, 結束, 字], ...] 或 {"words": [...]}）。
"""
import argparse
import difflib
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import lang  # noqa: E402

KINDS = [('final chorus', 'chorus'), ('chorus', 'chorus'), ('pre-chorus', 'verse'), ('verse', 'verse'),
         ('bridge', 'bridge'), ('intro', 'other'), ('outro', 'other'), ('hook', 'chorus'),
         ('副歌', 'chorus'), ('主歌', 'verse'), ('節', 'verse'), ('橋段', 'bridge'), ('前奏', 'other'), ('尾聲', 'other')]


def to_traditional(text):
    import opencc
    return opencc.OpenCC('s2twp').convert(text)


def clean(text):
    return re.sub(r'\s+', ' ', text).strip()


def keys(module, text):
    return [module.key(s[0]) for s in module.split(text)]


def asr_segments(asr, language, drop, drop_latin, split_after=3.0):
    pattern = re.compile(drop) if drop else None
    out = []
    for seg in asr['segments']:
        kept = []
        for w in seg.get('words', []):
            text = clean(w['word'])
            if language == 'zh':
                text = to_traditional(text)
            if not re.search(r'\w', text):
                continue
            if pattern and pattern.search(text):
                continue
            if drop_latin and re.fullmatch(r"[A-Za-z'’\- ]+", text):
                continue
            kept.append([round(w['start'], 3), round(max(w['end'], w['start'] + .05), 3), text])
        line = clean(to_traditional(seg['text']) if language == 'zh' else seg['text'])
        if pattern:
            line = clean(pattern.sub('', line))
        if drop_latin:
            line = clean(re.sub(r"(?<![\u3400-\u9fff])[A-Za-z][A-Za-z'’\-]*", '', line))
        if not kept or not re.search(r'\w', line):
            continue
        # 很長的一段（合唱、口白）在標點處切開，每一小段各自對正式歌詞。
        pieces = [[]]
        for w in kept:
            pieces[-1].append(w)
            if kept[-1][1] - kept[0][0] > split_after and re.search(r'[,.!?;，。！？]$', w[2]):
                pieces.append([])
        pieces = [p for p in pieces if p]
        if len(pieces) == 1:
            out.append(dict(t0=kept[0][0], t1=kept[-1][1], text=line, words=kept))
        else:
            for p in pieces:
                text = ''.join(('' if w[2][:1] in "'’-" else ' ') + w[2] for w in p)
                out.append(dict(t0=p[0][0], t1=p[-1][1], text=clean(text), words=p))
    return out


def parse_text(text):
    """正式歌詞：每行一句；[段落] 行記下段落種類；空行與書名號標題略過。"""
    lines, kind = [], 'verse'
    for raw in text.splitlines():
        raw = raw.strip().lstrip('#').strip()
        if not raw or raw.startswith('《'):
            continue
        m = re.fullmatch(r'\[(.*)\]|【(.*)】', raw)
        if m:
            label = (m.group(1) or m.group(2)).lower()
            kind = next((k for name, k in KINDS if name in label), 'other')
            continue
        lines.append(dict(text=raw, kind=kind, block=len(lines) and lines[-1]['block']))
        if lines[-1]['kind'] != (lines[-2]['kind'] if len(lines) > 1 else None):
            lines[-1]['block'] = len(lines) - 1
    return lines


def match_official(segments, official, module, threshold):
    """每段辨識結果對到正式歌詞連續一到兩行中最像的片段，顯示正式歌詞的字。

    重複唱的副歌、和聲回音都會各自對到；同分時選接在上一段後面最近的行。
    同一行被切成好幾段辨識結果時，接得上的段落合回一行。
    """
    syl = []  # 正式歌詞逐音節：(行號, 起字, 訖字, 讀音)
    for li, line in enumerate(official):
        for (s, *_), (c0, c1) in zip(module.split(line['text']), module.spans(line['text'])):
            syl.append((li, c0, c1, module.key(s)))
    starts = [next(k for k, x in enumerate(syl) if x[0] == li) for li in range(len(official))]
    ends = starts[1:] + [len(syl)]
    # 從每一行的每個音節起算，到這一行或下一行結尾：同一行裡重複的字（Novita ! Novita !）也能對到後一個。
    windows = [(i, n, w0, ends[i + n - 1]) for i in range(len(official)) for n in (1, 2)
               if i + n <= len(official) for w0 in range(starts[i], ends[i])]
    out = []
    prev = 0
    for seg in segments:
        a = keys(module, seg['text'])
        if not a:
            continue
        best = None
        for i, n, w0, w1 in windows:
            b = [x[3] for x in syl[w0:w1]]
            blocks = [x for x in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks() if x.size]
            if not blocks:
                continue
            m = sum(x.size for x in blocks)
            # 辨識稿頭尾沒對上的字，對應正式歌詞頭尾還沒涵蓋的字（辨識錯字）。
            lo = blocks[0].b - blocks[0].a
            hi = blocks[-1].b + len(a) - blocks[-1].a
            # 超出這個範圍的部分照樣算進分母，免得從句中切開的範圍比整行還划算。
            over = max(0, -lo) + max(0, hi - len(b))
            lo, hi = max(0, lo), min(len(b), hi)
            score = 2 * m / (len(a) + hi - lo + over)
            rank = (round(score, 2), -n, -(abs(w0 + lo - prev) + (.5 if w0 + lo < prev else 0)), -w0)
            if not best or rank > best[-1]:
                best = (score, w0 + lo, w0 + hi, rank)
        if not best or best[0] < threshold:
            print('略過（對不到正式歌詞）', seg['t0'], seg['text'], file=sys.stderr)
            continue
        score, g0, g1, _ = best
        prev = g1
        last = out[-1] if out else None
        if last and last['g1'] == g0 and seg['t0'] - last['t1'] < 1.5 and syl[g0][0] == syl[last['g0']][0]:
            last.update(t1=seg['t1'], g1=g1, words=last['words'] + seg['words'],
                        score=round(min(last['score'], score), 2))
        else:
            out.append(dict(t0=seg['t0'], t1=seg['t1'], g0=g0, g1=g1, words=seg['words'], score=round(score, 2)))
    for m in out:
        parts = []
        for li in sorted({syl[k][0] for k in range(m['g0'], m['g1'])}):
            ks = [k for k in range(m['g0'], m['g1']) if syl[k][0] == li]
            text = official[li]['text']
            c0, c1 = syl[ks[0]][1], syl[ks[-1]][2]
            whole = ks[0] == starts[li] and ks[-1] == ends[li] - 1
            parts.append(text if whole else text[c0:c1])
        first = official[syl[m['g0']][0]]
        ids = sorted({syl[k][0] for k in range(m['g0'], m['g1'])})
        m.update(text='　'.join(parts), kind=first['kind'], block=first['block'], ids=ids)
    return out


def sections_of(lines):
    out = []
    for line in lines:
        if out and out[-1]['kind'] == line['kind'] and (out[-1]['block'] == line['block']
                                                         or line['t0'] - out[-1]['to'] < 2):
            out[-1]['to'] = line['t1']
        else:
            out.append(dict(**{'from': line['t0']}, to=line['t1'], kind=line['kind'], block=line['block']))
    return [{'from': s['from'], 'to': s['to'], 'kind': s['kind']} for s in out]


def parse_lrc(text):
    rows = []
    for raw in text.splitlines():
        m = re.match(r'\[(\d+):(\d+(?:\.\d+)?)\](.*)', raw)
        if m:
            rows.append((int(m.group(1)) * 60 + float(m.group(2)), m.group(3).strip()))
    lines = []
    for (t, text), nxt in zip(rows, rows[1:] + [(None, '')]):
        if text:
            lines.append(dict(t0=round(t, 3), t1=round(nxt[0], 3) if nxt[0] else round(t + 4, 3), text=text))
    return lines


def from_lrc(lrc, source):
    words = source['words'] if isinstance(source, dict) else source
    words = [[round(a, 3), round(max(b, a + .05), 3), clean(t)] for a, b, t in words if clean(t)]
    lines = parse_lrc(lrc)
    for line in lines:
        # 行尾收到這一行最後一個字唱完（不超過下一行開頭）。
        inside = [w for w in words if line['t0'] - .3 <= w[0] < line['t1']]
        if inside:
            line['t1'] = round(min(line['t1'], inside[-1][1] + .2), 3)
    return lines, words


def proof(lines, title):
    mm = lambda t: f'{int(t // 60)}:{t % 60:05.2f}'
    out = [f'# {title} 歌詞待校對', '',
           '這份是語音辨識的結果，錯字很多。請照實際歌詞改「歌詞」欄，時間不用動。',
           '',
           '改好交回後不要只換 song.json 的字：音符的角是照每個字的聲母算的，錯字的聲母會留在譜上。',
           '把改好的歌詞存成一行一句的文字檔，重跑整條流程，歌詞、落角與時間一起更新：',
           '',
           '1. `tools/asr_lyrics.py asr.json --out words.json --language zh --text 校對後歌詞.txt`',
           '2. `tools/ctc_align.py words.json vocals.wav --out words.json`',
           '3. 用了 `--text` 的 words.json 會標成已校對；刪掉舊的歌曲資料夾，用 `tools/add_song.py` 重產（meta.yaml 若寫了 `lyricsVerified: false` 要拿掉）。', '',
           '| 開始 | 結束 | 歌詞（辨識稿） |', '|---|---|---|']
    for line in lines:
        out.append(f"| {mm(line['t0'])} | {mm(line['t1'])} | {line['text'].replace('|', '／')} |")
    return '\n'.join(out) + '\n'


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument('source', nargs='+', help='whisper 的 asr.json，可加 @起-訖 只取這段時間'
                        '（例如 a.json@0-28 b.json@57-200）；配 --lrc 時是逐字時間檔')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--language', choices=['zh', 'fr', 'en'], required=True)
    parser.add_argument('--text', type=Path, help='正式歌詞（每行一句，[段落] 行是段落標記）')
    parser.add_argument('--translation', type=Path, help='逐行翻譯（與 --text 的正式歌詞一行對一行）')
    parser.add_argument('--lrc', type=Path)
    parser.add_argument('--lines', type=Path, help='辨識不出來的段落：手標時間的正式歌詞行 [{"t0","t1","text"}]，'
                        '取代那段時間的辨識結果；音節照人聲起音排')
    parser.add_argument('--drop', help='要刪掉的辨識幻覺（正規表示式，比對每個字詞與每行）')
    parser.add_argument('--drop-latin', action='store_true', help='中文歌刪掉辨識出的英文字（多半是雜音）')
    parser.add_argument('--no-notes', help='符合的歌詞行照樣顯示但不出音符（正規表示式，例如笑聲）')
    parser.add_argument('--threshold', type=float, default=.45, help='對正式歌詞的最低相似度')
    parser.add_argument('--proof', type=Path, help='輸出待校對歌詞稿（Markdown）')
    parser.add_argument('--title', default='')
    args = parser.parse_args(argv)
    module = lang.get(args.language)
    sections = None
    if args.lrc:
        lines, words = from_lrc(args.lrc.read_text(), json.loads(Path(args.source[0]).read_text()))
    else:
        segments = []
        for spec in args.source:
            path, _, span = spec.partition('@')
            lo, hi = (float(x) for x in span.split('-')) if span else (0, float('inf'))
            segments += [seg for seg in asr_segments(json.loads(Path(path).read_text()), args.language,
                                                      args.drop, args.drop_latin) if lo <= seg['t0'] < hi]
        segments.sort(key=lambda seg: seg['t0'])
        manual = json.loads(args.lines.read_text()) if args.lines else []
        inside = lambda seg: any(m['t0'] - .2 <= seg['t0'] < m['t1'] for m in manual)
        if args.text:
            official = parse_text(args.text.read_text())
            matched = match_official([seg for seg in segments if not inside(seg)], official, module, args.threshold)
            for m in manual:
                same = next((o for o in official if o['text'] == m['text']), {'kind': 'verse', 'block': -1})
                ids = [k for k, o in enumerate(official) if o['text'] == m['text']][:1]
                matched.append(dict(t0=m['t0'], t1=m['t1'], text=m['text'], kind=same['kind'], ids=ids,
                                    block=same['block'], score=1, words=[w for seg in segments if inside(seg)
                                                                         for w in seg['words']
                                                                         if m['t0'] - .2 <= w[0] < m['t1']]))
            matched.sort(key=lambda m: m['t0'])
            if any(m['kind'] != 'verse' for m in matched):
                sections = sections_of(matched)
            lines = [dict(t0=m['t0'], t1=m['t1'], text=m['text']) for m in matched]
            if args.translation:
                # 逐行翻譯：跟正式歌詞同樣的行（段落標記不算），一行對一行。
                trans = [o['text'] for o in parse_text(args.translation.read_text())]
                if len(trans) != len(official):
                    print(f'翻譯 {len(trans)} 行，正式歌詞 {len(official)} 行，對不上', file=sys.stderr)
                shown = []
                for line, m in zip(lines, matched):
                    # 一行正式歌詞被拆成兩段唱時，譯文只跟著第一段出現。
                    whole = [official[k]['text'] for k in m['ids']] == m['text'].split('　')
                    parts = [trans[k] for k in m['ids'] if k < len(trans) and (whole or k not in shown)]
                    shown = m['ids']
                    if parts:
                        line['translation'] = '　'.join(parts)
            words = sorted({tuple(w) for m in matched for w in m['words']})
            words = [list(w) for w in words]
            for m in matched:
                print(f"{m['t0']:7.2f} {m['score']:.2f} {m['text']}")
        else:
            lines = [dict(t0=s['t0'], t1=s['t1'], text=s['text']) for s in segments if not inside(s)]
            lines = sorted(lines + [dict(m) for m in manual], key=lambda l: l['t0'])
            words = [w for s in segments for w in s['words']]
    if args.no_notes:
        quiet = re.compile(args.no_notes)
        for line in lines:
            if quiet.search(line['text']):
                line['notes'] = False
    data = dict(language=args.language, verified=bool(args.text or args.lrc), lines=lines, words=words)
    if sections:
        data['sections'] = sections
    args.out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n')
    print(len(lines), '行', len(words), '個字詞', file=sys.stderr)
    if args.proof:
        args.proof.parent.mkdir(parents=True, exist_ok=True)
        args.proof.write_text(proof(lines, args.title or args.out.stem))


if __name__ == '__main__':
    main()
