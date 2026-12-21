"""中文：每個字照拼音聲母落角（作者 12-21 定「聲母對墨文子音」），鼻音韻尾（-n、-ng）在困難譜拉長。

聲母 → 角：
  g k h → 0 時間　d t → 1 空間　z c s → 2 主體　zh ch sh r → 3 客體
  b p f w → 4 行為　m n → 5 狀態　j q x → 6 因果　l、y、沒有聲母 → 7 意識
w、y 照拼音寫法算聲母（pypinyin 非嚴格模式），所以「我」落 4、「有」落 7。
查拼音前先轉成簡體（pypinyin 的詞組讀音以簡體為主），正體的破音字才查得到：銀行、人參、乾淨。
歌詞裡夾的英文字：全大寫的縮寫逐字母唸（KB → K、B），其他照母音組算音節；數字換成國字再查。
"""
import re

import opencc
from pypinyin import Style, pinyin

_T2S = opencc.OpenCC('t2s')


def simplified(han):
    """逐字轉簡體查拼音用；轉換改變字數（少見的詞組換字）時用原文，讀音才對得回原字。"""
    out = _T2S.convert(han)
    return out if len(out) == len(han) else han

GROUPS = [('g k h', 0), ('d t', 1), ('z c s', 2), ('zh ch sh r', 3),
          ('b p f w', 4), ('m n', 5), ('j q x', 6), ('l y', 7)]
ONSETS = {c: lane for names, lane in GROUPS for c in names.split()}
ONSETS[''] = 7

# 英文字母單獨唸出來時的開頭音（照台灣常見唸法），對到上表的聲母。
LETTER_NAMES = dict(A='', B='b', C='s', D='d', E='', F='', G='j', H='', I='', J='j', K='k', L='',
                    M='', N='', O='', P='p', Q='k', R='', S='', T='t', U='y', V='w', W='d',
                    X='', Y='w', Z='z')
# 英文單字裡的子音字母對到最接近的聲母。
LETTERS = dict(b='b', c='k', d='d', f='f', g='g', h='h', j='j', k='k', l='l', m='m', n='n', p='p',
               q='k', r='r', s='s', t='t', v='f', w='w', x='s', y='y', z='z')
DIGITS = dict(zip('0123456789', '零一二三四五六七八九'))
TOKEN = re.compile(r'[A-Za-z]+|[0-9]|[\u3400-\u9fff]')


def lane(onset):
    return ONSETS[onset]


def latin(word):
    if word.isupper() and len(word) <= 4:
        return [(ch, LETTER_NAMES[ch], False, True) for ch in word]
    out = []
    for m in re.finditer(r'([^aeiouy]*)([aeiouy]+)', word.lower()):
        head = m.group(1)
        out.append((word[m.start():m.end()], LETTERS.get(head[-1:], '') if head else '', False, not out))
    if len(out) > 1 and word.lower().endswith('e') and out[-1][0].lower().endswith('e'):
        out.pop()  # 英文字尾不發音的 e
    return out or [(word, LETTERS.get(word[0].lower(), ''), False, True)]


def split(text):
    tokens = [DIGITS.get(t, t) for t in TOKEN.findall(text)]
    # 整段一起查拼音，破音字才看得到前後文（長大、還有）。
    han = simplified(''.join(t for t in tokens if not t.isascii()))
    initials = iter(p[0] for p in pinyin(han, style=Style.INITIALS, strict=False))
    finals = iter(p[0] for p in pinyin(han, style=Style.FINALS, strict=False))
    out = []
    for token in tokens:
        if token.isascii():
            out.extend(latin(token))
            continue
        initial, final = next(initials), next(finals)
        out.append((token, initial if initial in ONSETS else '', final.endswith(('n', 'ng')), True))
    return out


def key(syl):
    """比對辨識稿與正式歌詞用的讀音（不分聲調），同音錯字也對得上。"""
    if syl.isascii():
        return syl.lower()
    return pinyin(simplified(syl), style=Style.NORMAL, strict=False)[0][0]


def spans(text):
    """每個音節在原文中的字元位置（與 split 一一對應），英文字的幾個音節共用整個字。"""
    out = []
    for m in TOKEN.finditer(text):
        n = len(latin(m.group())) if m.group().isascii() and m.group().isalpha() else 1
        out += [(m.start(), m.end())] * n
    return out
