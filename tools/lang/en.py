"""英文（含歌詞裡夾的拉丁文）：每個音節照開頭的子音音素落角，分類比照中文聲母表與法文模組（作者 12-21 定「聲母對墨文子音」）。

音素 → 角（依發音部位對到中文最接近的一類，跟法文模組同一套）：
  k g h → 0 時間　軟顎塞音；英文 h 照中文歌裡英文字的做法（zh.LETTERS 的 h → 聲母 h）歸時間。
  t d θ → 1 空間　齒齦塞音；th（θ ð）照法文模組 th → t 歸這裡。
  s z   → 2 主體　齒齦擦音。
  ʃ ʒ tʃ dʒ r → 3 客體　齦後音（sh、ch、j、軟 g）同法文 ch、j；英文 r（捲舌近音）同中文 r。
  p b f v w → 4 行為　唇音，同中文 b p f w。
  m n   → 5 狀態　鼻音。
  （6 因果：英文沒有硬顎鼻音，不會用到。）
  l j、沒有子音 → 7 意識　同中文 l、y 與零聲母；y 開頭（you、yet）是 j。

切音節照拼寫：母音組（y 在子音後也算母音）是核心，子音群在兩組之間切開（塞音或 f 接 l、r 留在一起，但 dl、tl 拆開，
sh、ch、th、ph、ck、wh 不拆開）。字尾不發音的 e、es、ed 不算一個音節（子音＋le 的 -tle 照算）。
拼寫規則切錯的字（多半是拉丁文：Domine、usque、tuus）寫在 WORDS 例外表。開頭子音取第一個會發音的子音（kn 的 k、wr 的 w 不發音）。
"""
import re
import unicodedata

GROUPS = [('k g h', 0), ('t d θ', 1), ('s z', 2), ('ʃ ʒ tʃ dʒ r', 3), ('p b f v w', 4),
          ('m n', 5), ('l j', 7)]
ONSETS = {c: lane for names, lane in GROUPS for c in names.split()}
ONSETS[''] = 7

VOWELS = set('aeiouy')
FRONT = set('eiy')
LIQUID_OK = set('bcdfgkpt')
DIGRAPHS = {'sh': 'ʃ', 'ch': 'tʃ', 'th': 'θ', 'ph': 'f', 'ck': 'k', 'wh': 'w', 'qu': 'k', 'gh': 'g'}
SIMPLE = dict(b='b', c='k', d='d', f='f', g='g', h='h', j='dʒ', k='k', l='l', m='m', n='n', p='p',
              q='k', r='r', s='s', t='t', v='v', w='w', x='k', y='j', z='z')

# 拼寫規則切不對的字：音節（照原字母拆開）與各音節開頭子音。
# 拉丁文照教會拉丁文唸：每個母音都唸、ae 一個音、c 在 e、i 前唸 tʃ、g 在 e、i 前唸 dʒ。
WORDS = {
    'domine': (['do', 'mi', 'ne'], ['d', 'm', 'n']),
    'dominus': (['do', 'mi', 'nus'], ['d', 'm', 'n']),
    'meus': (['me', 'us'], ['m', '']),
    'deus': (['de', 'us'], ['d', '']),
    'tuus': (['tu', 'us'], ['t', '']),
    'etiam': (['e', 'ti', 'am'], ['', 't', '']),
    'usque': (['us', 'que'], ['', 'k']),
    'ignem': (['ig', 'nem'], ['', 'n']),
    'sanguinem': (['san', 'gui', 'nem'], ['s', 'g', 'n']),
    'fidelis': (['fi', 'de', 'lis'], ['f', 'd', 'l']),
    'ero': (['e', 'ro'], ['', 'r']),
    'finem': (['fi', 'nem'], ['f', 'n']),
    'tenebris': (['te', 'ne', 'bris'], ['t', 'n', 'b']),
    'tenebrarum': (['te', 'ne', 'bra', 'rum'], ['t', 'n', 'b', 'r']),
    'caelum': (['cae', 'lum'], ['tʃ', 'l']),
    'cadit': (['ca', 'dit'], ['k', 'd']),
    'daemon': (['dae', 'mon'], ['d', 'm']),
    'ego': (['e', 'go'], ['', 'g']),
    'amen': (['a', 'men'], ['', 'm']),
    'credo': (['cre', 'do'], ['k', 'd']),
    # 英文：拼寫的子音跟讀音對不上的字
    'one': (['one'], ['w']),
    'once': (['once'], ['w']),
    'who': (['who'], ['h']),
    'angels': (['an', 'gels'], ['', 'dʒ']),
    'everything': (['ev', 'ery', 'thing'], ['', 'r', 'θ']),
    'every': (['ev', 'ery'], ['', 'r']),
    'forever': (['for', 'e', 'ver'], ['f', '', 'v']),
}


def lane(onset):
    return ONSETS[onset]


def phone_of(cluster, nucleus):
    """子音群取第一個會發音的子音音素。"""
    c = cluster
    if c.startswith(('kn', 'gn')):
        c = c[1:]
    if c.startswith('wr'):
        c = c[1:]
    i = 0
    while i < len(c):
        two = c[i:i + 2]
        if two in DIGRAPHS:
            return DIGRAPHS[two]
        ch = c[i]
        if ch == 'c':
            return 's' if (c[i + 1:i + 2] or nucleus[:1]) in FRONT else 'k'
        if ch == 'g':
            return 'dʒ' if c[i + 1:i + 2] == '' and nucleus[:1] in ('e', 'i') else 'g'
        if ch in SIMPLE:
            return SIMPLE[ch]
        i += 1
    return ''


def tokens(cluster):
    out, i = [], 0
    while i < len(cluster):
        two = cluster[i:i + 2]
        if two in DIGRAPHS and two != 'qu':
            out.append(two); i += 2
        else:
            out.append(cluster[i]); i += 1
    return out


def word_syllables(word):
    """一個字切成 [(音節文字, 開頭子音音素)]，音節文字保留原本的大小寫。"""
    clean = re.sub(r"[^A-Za-z]", '', word.replace('’', "'"))
    w = clean.lower()
    if not w:
        return []
    if w in WORDS:
        parts, phones = WORDS[w]
        out, k = [], 0
        for p, ph in zip(parts, phones):
            out.append((clean[k:k + len(p)], ph))
            k += len(p)
        return out
    # y 在字首或母音前是子音
    marks = ['Y' if c == 'y' and i + 1 < len(w) and w[i + 1] in VOWELS - {'y'} and (i == 0 or w[i - 1] in VOWELS)
             else c for i, c in enumerate(w)]
    # qu 的 u 不是母音
    for i, c in enumerate(w):
        if c == 'u' and i and w[i - 1] == 'q':
            marks[i] = 'U'
    m = ''.join(marks)
    groups = [[g.group(1), g.group(2)] for g in re.finditer(r'([^aeiouy]*)([aeiouy]+)', m)]
    tail = re.search(r'[^aeiouy]*$', m).group()
    if not groups:
        return [(clean, phone_of(w, ''))]
    # 字尾不發音的 e、es、ed（不是唯一的母音組；子音＋le 照算一個音節）
    if len(groups) > 1 and groups[-1][1] == 'e':
        prev_tail = groups[-1][0]
        silent = (tail == '' and not (prev_tail.endswith('l') and len(prev_tail) >= 2 and prev_tail[-2] not in 'l')
                  and prev_tail != '') \
            or (tail == 's' and prev_tail[-1:] not in ('s', 'z', 'x') and prev_tail[-2:] not in ('ch', 'sh')
                and prev_tail[-2:] not in ('ce', 'ge') and not prev_tail.endswith(('c', 'g'))) \
            or (tail == 'd' and prev_tail[-1:] not in ('t', 'd') and prev_tail != '')
        if tail == '' and prev_tail.endswith('l') and len(prev_tail) >= 2 and prev_tail[-2] not in VOWELS:
            silent = False
        if silent:
            cons, _ = groups.pop()
            tail = cons + 'e' + tail
    syll = []
    carry = groups[0][0]
    for gi, (cons, nucleus) in enumerate(groups):
        onset = carry if gi else cons
        if gi + 1 < len(groups):
            toks = tokens(groups[gi + 1][0])
            keep = len(toks) - 1 if toks else 0
            if len(toks) >= 2 and toks[-1] in ('l', 'r') and toks[-2][-1] in LIQUID_OK \
                    and not (toks[-1] == 'l' and toks[-2] in ('d', 't')):
                keep = len(toks) - 2
            if gi + 2 == len(groups) and groups[-1][1] == 'e' and not tail and len(toks) >= 2 and toks[-1] == 'l':
                keep = len(toks) - 2  # 字尾子音＋le（lit-tle）
            coda = ''.join(toks[:keep])
            carry = ''.join(toks[keep:])
        else:
            coda = tail
        syll.append((onset, nucleus, coda))
    out, k = [], 0
    for onset, nucleus, coda in syll:
        n = len(onset) + len(nucleus) + len(coda)
        out.append((clean[k:k + n], phone_of(onset.replace('Y', 'y').replace('U', 'u'),
                                             nucleus.replace('Y', 'y'))))
        k += n
    return out


WORD = re.compile(r"[A-Za-z’']+")


def split(text):
    """[(音節文字, 開頭子音音素, 是否拉長, 是否字首)]；鼻音韻尾（-n、-m、-ng）在困難譜拉長。"""
    out = []
    for m in WORD.finditer(text):
        parts = word_syllables(m.group())
        for i, (syl, phone) in enumerate(parts):
            low = syl.lower()
            out.append((syl, phone, low.endswith(('n', 'm', 'ng')), i == 0))
    return out


def spans(text):
    """每個音節在原文中的字元位置（與 split 一一對應），同一個字的音節共用整個字。"""
    return [(m.start(), m.end()) for m in WORD.finditer(text) for _ in word_syllables(m.group())]


def key(syl):
    """比對用的讀音：開頭子音所屬的角＋母音字母。辨識常把 t、d 聽混，同一類就算對上。"""
    parsed = word_syllables(syl)
    if not parsed:
        return syl.lower()
    vowels = ''.join(c for c in unicodedata.normalize('NFD', syl.lower()) if c in 'aeiouy')
    return f'{ONSETS[parsed[0][1]]}{vowels}'
