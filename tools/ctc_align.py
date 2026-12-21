#!/usr/bin/env python3
"""用已知歌詞對人聲分軌做 CTC 強制對齊，替 words.json 的每一行補上逐音節開頭時間（lines[].ctc）。

辨識稿的逐字時間只準到字（法文一個字好幾個音節要內插），而且整句常偏移；
有正式歌詞時，直接拿歌詞文字去對聲音比較準。模型是 torchaudio 的 MMS_FA（多語言、羅馬字），
第一次執行會下載約 1.3 GB 到 ~/.cache/torch。中文先轉成不帶聲調的拼音，法文去掉重音符號。

  tools/ctc_align.py words.json vocals.wav --out words.json

words.py 看到 ctc 就用它當估計時間，再照同一套規則吸附到人聲起音。
"""
import argparse
import json
import subprocess
import sys
import unicodedata
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import lang  # noqa: E402

PAD = .35


def letters(text):
    """羅馬字只留模型認得的小寫字母。"""
    text = unicodedata.normalize('NFKD', text.lower().replace('ü', 'u'))
    return ''.join(c for c in text if 'a' <= c <= 'z')


def romanize(module, syl):
    if module.__name__.endswith('zh') and not syl.isascii():
        return letters(module.key(syl))
    return letters(syl)


def audio(path):
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '16000',
                                   '-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4').copy()


def align_line(model, labels, wav, t0, t1, sylls, device):
    import torch
    from torchaudio.functional import forced_align, merge_tokens
    a, b = max(0, int((t0 - PAD) * 16000)), min(len(wav), int((t1 + PAD) * 16000))
    seg = torch.from_numpy(wav[a:b])[None].to(device)
    with torch.inference_mode():
        emission, _ = model(seg)
    star = labels['*']
    tokens, owner = [star], [None]
    for i, syl in enumerate(sylls):
        for c in syl:
            tokens.append(labels[c])
            owner.append(i)
    tokens.append(star)
    owner.append(None)
    if len(tokens) - 2 == 0 or emission.shape[1] < len(tokens) * 2:
        return None
    path, scores = forced_align(emission, torch.tensor([tokens], device=device), blank=0)
    spans = merge_tokens(path[0], scores[0].exp())
    frame = (b - a) / 16000 / emission.shape[1]
    starts = [None] * len(sylls)
    for k, span in enumerate(spans):
        i = owner[k]
        if i is not None and starts[i] is None:
            starts[i] = round(a / 16000 + span.start * frame, 3)
    return starts


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('words')
    parser.add_argument('vocals')
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    import torch
    import torchaudio
    bundle = torchaudio.pipelines.MMS_FA
    device = 'cuda' if torch.cuda.is_available() else 'cpu'
    model = bundle.get_model(with_star=True).to(device)
    labels = {c: i for i, c in enumerate(bundle.get_labels(star='*'))}
    data = json.loads(Path(args.words).read_text())
    module = lang.get(data['language'])
    wav = audio(args.vocals)
    done = 0
    for line in data['lines']:
        line.pop('ctc', None)
        if line.get('notes', True) is False:
            continue
        sylls = [romanize(module, s[0]) for s in module.split(line['text'])]
        if not any(sylls):
            continue
        starts = align_line(model, labels, wav, line['t0'], line['t1'], sylls, device)
        if starts:
            line['ctc'] = starts
            done += 1
    Path(args.out).write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n')
    print(f'{done} 行對齊完成，寫入 {args.out}')


if __name__ == '__main__':
    main()
