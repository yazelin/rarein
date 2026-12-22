"""歌詞語言模組：把唱出的文字切成音節，決定每個音節落在墨文的哪一個角。

每個模組提供：
- ONSETS：開頭子音（中文用拼音聲母，法文用音素）對到角（0–7）的表，同一個音永遠同一個角。
- split(text)：把一段歌詞切成 [(音節文字, 開頭子音, 是否拉長)]，不會唱出來的標點略過。
- lane(onset)：開頭子音對到的角；墨文的 ha 回 8（中央）。

墨文（ink）保留原本的讀音規則；中文（zh）、法文（fr）、英文（en，含夾在裡面的拉丁文）照「聲母對墨文子音」（作者 12-21 定）。
"""
from importlib import import_module

LANGUAGES = ('ink', 'zh', 'fr', 'en')


def get(language='ink'):
    if language not in LANGUAGES:
        raise ValueError(f'不支援的歌詞語言：{language}')
    return import_module(f'lang.{language}')
