/** 開場故事用到的外部素材與程式：收錄頁的「故事」一段照這份列出。音效逐檔核對過加工紀錄，只列實際用到的。 */
export type StoryCredit = { what: string, title: string, author: string, license: string, url: string, note?: string }

export const STORY_CODE: StoryCredit = {
  what: '水墨筆刷與宣紙合成', title: 'Lemo-Opuscar', author: 'Lemomo（LemoLab）', license: 'MIT',
  url: 'https://github.com/lemomo-ai/lemo-opuscar', note: '改寫自原專案的筆刷引擎與宣紙合成器',
}

export const STORY_SOUNDS: StoryCredit[] = [
  { what: '磨墨', title: 'Pestle and mortar grinding salt', author: 'ScouseMouseJB', license: 'CC BY 4.0', url: 'https://freesound.org/people/ScouseMouseJB/sounds/536704/', note: '石臼磨鹽，剪段、濾波' },
  { what: '寫字', title: 'Brush Writing SFX', author: 'runirasmussen', license: 'CC BY 3.0', url: 'https://freesound.org/people/runirasmussen/sounds/178445/', note: '剪段、濾波' },
  { what: '雨', title: 'Soft Rain in Forest Raindrops fall on leaves', author: 'Borgory', license: 'CC0', url: 'https://freesound.org/people/Borgory/sounds/678435/' },
  { what: '嗩吶', title: '01《風入松》北管嗩吶：林祐正', author: 'Studio Suona 吹鼓吹工作室', license: 'CC BY', url: 'https://www.youtube.com/watch?v=szZjrHNBsvo', note: '剪段' },
  { what: '溪水', title: 'stream-river-water-up-close', author: 'jackthemurray', license: 'CC0', url: 'https://freesound.org/people/jackthemurray/sounds/433589/' },
  { what: '蟬', title: 'Taiwan Alishan Forest in June - Dense Cicada Chorus', author: 'BayTsai', license: 'CC0', url: 'https://freesound.org/people/BayTsai/sounds/860235/' },
  { what: '鳥（畫眉）', title: 'Huamei June 4 1053 AM 2025', author: 'Jidanni', license: 'CC0', url: 'https://commons.wikimedia.org/wiki/File:Huamei_June_4_1053_AM_2025.ogg' },
  { what: '青蛙', title: '十分瀑布附近的蛙叫聲', author: 'Guo-Fu Tseng', license: 'CC BY', url: 'https://www.youtube.com/watch?v=onxW4LBr4OM', note: '剪段' },
  { what: '海浪', title: 'Sea: Waves', author: 'DenisChardonnet（BigSoundBank）', license: 'CC0', url: 'https://bigsoundbank.com/sea-waves-s0266.html' },
  { what: '鯨', title: "Humpback Whale Sings, Vava'u, Tonga", author: 'lifepluswild', license: 'CC BY', url: 'https://www.youtube.com/watch?v=lznv6ny8XHY', note: '剪段' },
  { what: '聲納', title: 'Echo-ping-SBNMS-NOAA-PAGroup-01-amplified-echosounder-clip', author: 'NOAA Passive Acoustics Branch', license: '公有領域（美國聯邦政府作品）', url: 'https://www.fisheries.noaa.gov/national/science-data/sounds-ocean-environmental-and-anthropogenic', note: '取一聲、加回音重複' },
]

/** 故事裡用到墨律自己的聲音（不是外部素材），照實寫怎麼做的。 */
export const STORY_OWN = [
  '寫信的人哼的歌：照〈黑潮之刃〉人聲的旋律合成，再用 Seed-VC 轉成格莉奇的聲音。',
  '墨群的歌：〈黑潮之刃〉人聲分軌疊成合唱。結尾的前奏取自〈黑潮之刃〉。',
  '字型：芫荽（Iansui，SIL OFL 1.1）、AR PL UKai（文鼎 Arphic Public License）、青柳隷書しも（免費字型，作者 SIMO）。',
]
