"""墨文（inkspeak）：子音 ktsrvmdl 依序對 0–7 角，ha 是否定、按中央，內側字尾 n 拉長。"""
CONSONANTS = 'ktsrvmdl'
ONSETS = {c: i for i, c in enumerate(CONSONANTS)}


def lane(onset):
    return 8 if onset == 'ha' else ONSETS[onset]


def onset(syl):
    return 'ha' if syl == 'ha' else syl[0]


def split(text):
    return [(s, onset(s), s != 'ha' and s.endswith('n'), True) for s in text.replace(',', ' ').split()]


def key(syl):
    return syl


def spans(text):
    import re
    return [(m.start(), m.end()) for m in re.finditer(r'[^\s,]+', text)]
