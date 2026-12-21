"""法文：每個音節照開頭的子音音素落角，分類比照中文的聲母表（作者 12-21 定「聲母對墨文子音」）。

音素 → 角（依發音部位對到中文最接近的一類）：
  k g ʁ → 0 時間　軟顎、小舌音。法文 r 是小舌擦音 [ʁ]，跟中文 h（軟顎擦音 [x]）同在舌根、同為擦音，
                  所以歸時間，不跟拼寫上的中文 r（捲舌）走。
  t d   → 1 空間　齒齦塞音，同中文 d t。
  s z   → 2 主體　齒齦擦音，同中文 z c s。
  ʃ ʒ   → 3 客體　齦後擦音（ch、j），最接近中文捲舌的 sh、r。
  p b f v w ɥ → 4 行為　唇音與圓唇滑音（oi、ou、ui 開頭的 w、ɥ），同中文 b p f w。
  m n   → 5 狀態　鼻音，同中文 m n。
  ɲ     → 6 因果　硬顎鼻音（gn），發音部位與中文 j q x 同在硬顎。
  l j、沒有子音 → 7 意識　同中文 l、y 與零聲母；不發音的 h 算沒有子音。

切音節用拼寫規則（母音組為核心，子音群在兩組之間切開，塞音或 f、v 接 l、r 留在一起），
字尾不發音的 e、es 不算一個音節，省音（l'、c'、qu'）的子音接到下一個音節。連誦不處理。
"""
import re

GROUPS = [('k g ʁ', 0), ('t d', 1), ('s z', 2), ('ʃ ʒ', 3), ('p b f v w ɥ', 4),
          ('m n', 5), ('ɲ', 6), ('l j', 7)]
ONSETS = {c: lane for names, lane in GROUPS for c in names.split()}
ONSETS[''] = 7

VOWELS = set('aeiouyàâäéèêëîïôöûùüÿœæ')
FRONT = set('eiyéèêëîïÿ')
LIQUID_OK = set('bcdfgkptv')
SIMPLE = dict(b='b', d='d', f='f', j='ʒ', k='k', l='l', m='m', n='n', p='p', r='ʁ', t='t',
              v='v', w='w', x='k', z='z', ç='s', q='k')


def lane(onset):
    return ONSETS[onset]


def consonants(text):
    """子音字串切成 (字母, 音素) 記號；h 不發音，傳回空音素。"""
    out, i = [], 0
    while i < len(text):
        two = text[i:i + 2]
        if two in ('ch', 'sh'):
            out.append((two, 'ʃ')); i += 2
        elif two == 'ph':
            out.append((two, 'f')); i += 2
        elif two == 'th':
            out.append((two, 't')); i += 2
        elif two == 'gn':
            out.append((two, 'ɲ')); i += 2
        elif two in ('ck', 'qu'):
            out.append((two, 'k')); i += 2
        else:
            out.append((text[i], SIMPLE.get(text[i], '' if text[i] == 'h' else text[i]))); i += 1
    return out


def word_syllables(word):
    w = word.lower().replace('’', "'")
    w = re.sub(r"^(qu|[ldcjmnst])'", lambda m: m.group(1), w)
    w = re.sub(r'[^a-zàâäéèêëîïôöûùüÿœæç]', '', w)
    if not w:
        return []
    # 字尾不發音的 e、es（前面是子音、且不是唯一的母音）
    stripped = re.sub(r'(?<=[^aeiouyàâäéèêëîïôöûùüÿœæ])es?$', '', w)
    if any(c in VOWELS for c in stripped):
        w = stripped
    # qu、gu 的 u 不是母音；字首或母音間的 y 是滑音 j
    marks = list(w)
    for i, c in enumerate(w):
        if c == 'u' and i and w[i - 1] in 'qg' and i + 1 < len(w) and w[i + 1] in VOWELS:
            marks[i] = '#'
        if c == 'y' and i + 1 < len(w) and w[i + 1] in VOWELS and (i == 0 or w[i - 1] in VOWELS):
            marks[i] = 'Y'
    parts = re.findall(r'[^aeiouyàâäéèêëîïôöûùüÿœæ]*[aeiouyàâäéèêëîïôöûùüÿœæ]+|[^aeiouyàâäéèêëîïôöûùüÿœæ]+$',
                       ''.join(marks))
    # parts：每個是「前面的子音群＋母音組」，最後可能剩一段字尾子音。
    groups = []
    for part in parts:
        m = re.match(r'([^aeiouyàâäéèêëîïôöûùüÿœæ]*)(.*)', part)
        groups.append([m.group(1), m.group(2)])
    if groups and not groups[-1][1]:
        tail = groups.pop()[0]
        if groups:
            groups[-1].append(tail)
    syllables = []
    carry = ''
    for gi, g in enumerate(groups):
        cluster, nucleus = carry + g[0], g[1]
        tail = g[2] if len(g) > 2 else ''
        nxt = groups[gi + 1][0] if gi + 1 < len(groups) else ''
        # 把下一組前面的子音群切開：留一部分當本音節的韻尾。
        toks = consonants(nxt.replace('#', 'u').replace('Y', 'y'))
        keep = len(toks) - 1 if toks else 0
        if len(toks) >= 2 and toks[-1][0] in 'lr' and toks[-2][0][-1] in LIQUID_OK:
            keep = len(toks) - 2
        coda = ''.join(t[0] for t in toks[:keep])
        carry = ''
        if gi + 1 < len(groups):
            groups[gi + 1][0] = ''.join(t[0] for t in toks[keep:])
        onset_text = cluster.replace('#', 'u').replace('Y', 'y')
        syllables.append((onset_text, nucleus.replace('Y', 'y'), coda + tail))
    out = []
    for si, (onset_text, nucleus, coda) in enumerate(syllables):
        phone = ''
        toks = consonants(onset_text)
        for letters, p in toks:
            if not p:
                continue
            phone = p
            if letters in ('c', 'g'):
                if nucleus[:1] in FRONT:
                    phone = 's' if letters == 'c' else 'ʒ'
                else:
                    phone = 'k' if letters == 'c' else 'g'
            if letters == 's' and len(toks) == 1 and si > 0 and not syllables[si - 1][2]:
                phone = 'z'  # 母音之間的單一 s 濁化
            if letters == 'y':
                phone = 'j'
            break
        if not phone:
            if nucleus.startswith(('oi', 'oy')) or (nucleus.startswith('ou') and len(nucleus) > 2):
                phone = 'w'
            elif nucleus.startswith('ui'):
                phone = 'ɥ'
            elif nucleus.startswith('i') and len(nucleus) > 1 and nucleus[1] in VOWELS:
                phone = 'j'
        following = syllables[si + 1][0] if si + 1 < len(syllables) else ''
        nasal = coda[:1] in ('n', 'm') and coda[:2] not in ('nn', 'mm') and following[:1] not in ('n', 'm')
        out.append((onset_text + nucleus + coda, phone, nasal, si == 0))
    return out


WORD = re.compile(r"[^\s\-,.!?;:«»\"]+")


def split(text):
    out = []
    for word in WORD.findall(text):
        out.extend(word_syllables(word))
    return out


def spans(text):
    """每個音節在原文中的字元位置（與 split 一一對應），同一個字的音節共用整個字。"""
    return [(m.start(), m.end()) for m in WORD.finditer(text) for _ in word_syllables(m.group())]


def key(syl):
    """比對用的讀音：開頭子音所屬的角＋母音字母（去重音）。辨識常把 t、d 或 c'est、sept 聽混，同一類就算對上。"""
    import unicodedata
    parsed = word_syllables(syl)
    if not parsed:
        return syl.lower()
    _, phone, _, _ = parsed[0]
    vowels = ''.join(c for c in unicodedata.normalize('NFD', syl.lower()) if c in 'aeiouy')
    return f'{ONSETS[phone]}{vowels}'
