#!/usr/bin/env python3
"""在暫存目錄完成製譜與檢查，通過後才加入曲庫。"""
import argparse
import re
import subprocess
import tempfile
from pathlib import Path

import yaml
import align
import chart_gen
import drums
import energy
import lang
import video
import words
from catalog import read, write, check, build


def suggest(notes, seconds):
    chords = len(notes) - len({n['t'] for n in notes})
    weight = len(notes) + chords + sum({'hold': 1, 'slide': 3}.get(n['type'], 0) for n in notes)
    return max(1, round(2 + 2 * weight / seconds))


def run(args, tmp):
    folder = tmp/args.id
    folder.mkdir()
    song = yaml.safe_load(args.meta.read_text())
    cover = args.meta.parent/song['cover']
    data = read(args.lyrics)
    timed = isinstance(data, dict) and 'words' in data
    song.setdefault('language', data.get('language', 'ink') if timed else 'ink')
    lang.get(song['language'])
    if timed:
        # 非墨文歌：歌詞行＋逐字時間（tools/asr_lyrics.py 產生），音節之後照人聲對時間。
        song['lines'] = words.song_lines(data)
        if 'sections' not in song:
            song['sections'] = data['sections']
        if 'lyricsVerified' not in song and 'verified' in data:
            song['lyricsVerified'] = data['verified']
    elif isinstance(data, dict):
        song.update(lines=data['lines'], sections=data['sections'])
        data = song['lines']
    aligned = not timed and 'syl' in data[0]
    if not aligned and not timed:
        song['lines'] = data
    song.update(id=args.id, audio='song.mp3', cover='cover.webp')
    audio = folder/song['audio']
    subprocess.run(['ffmpeg','-v','error','-i',args.audio,'-ac','2','-b:a','128k',audio],check=True)
    song['duration'] = float(subprocess.check_output(['ffprobe','-v','error','-show_entries',
        'format=duration','-of','csv=p=0',audio]))
    stems = args.stems
    if not stems:
        print('分離人聲與伴奏')
        subprocess.run([Path.home()/'.cache/rarein-tools/bin/python','-m','demucs','--two-stems',
                        'vocals','-n','htdemucs','-o',tmp,args.audio],check=True)
        stems = tmp/'htdemucs'/args.audio.stem
    backing = stems/'no_vocals.wav'
    # 補拍對齊需要先取得第一拍相位。
    song['offset'] = drums.detect(backing,song['bpm'])[0]
    # 選填的 MV 影片（橫式、直式），路徑相對於 meta.yaml；不合規格的壓成 720p H.264。
    for key in ('video', 'videoPortrait'):
        if key in song:
            name = 'mv.mp4' if key == 'video' else 'mvv.mp4'
            video.prepare(args.meta.parent/song[key], folder/name, portrait=key == 'videoPortrait')
            song[key] = name
            if 'mvOffset' not in song:
                lag = video.offset(folder/name, audio)
                print(key, 'MV 與音檔時間差', lag, '秒')
                if lag is not None and abs(lag) > .02:
                    if lag < 0:
                        raise ValueError(f'{key} 比音檔晚開始 {-lag} 秒，請先剪掉影片開頭')
                    song['mvOffset'] = lag
    write(folder/'song.json',song)
    if timed:
        rows = words.build(song, data, stems/'vocals.wav')
    else:
        rows = data if aligned else align.align(song,stems/'vocals.wav')
    write(folder/'syllables.json',rows)
    chart_gen.generate(folder,backing)
    energy.main(folder,stems)
    for level in ('normal','hard'):
        info = song['charts'][level]
        info['file'] = level+'.json'
        value = suggest(read(folder/info['file'])['notes'],song['duration'])
        info.setdefault('level',value)
        print(level,'建議等級',value)
    write(folder/'song.json',song)
    # 封面裁成 16:9（置中）再縮放。
    crop = "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'"
    for name,width in [('cover',1280),('thumb',256)]:
        subprocess.run(['ffmpeg','-v','error','-i',cover,'-frames:v','1','-vf',f'{crop},scale={width}:-2',
                        folder/(name+'.webp')],check=True)
    entries = build(args.root) + [check(folder)]
    write(tmp/'index.json',entries)
    folder.rename(args.root/args.id)
    try:
        (tmp/'index.json').replace(args.root/'index.json')
    except OSError:
        (args.root/args.id).rename(folder)
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('id')
    for name in ('audio','lyrics','meta'):
        parser.add_argument('--'+name,type=Path,required=True)
    parser.add_argument('--root',type=Path,default=Path('songs'))
    parser.add_argument('--stems',type=Path)
    args = parser.parse_args()
    if not re.fullmatch('[a-z0-9-]{1,64}',args.id) or (args.root/args.id).exists():
        parser.error('代號不合法或歌曲已存在')
    try:
        args.root.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='.add-',dir=args.root) as tmp:
            run(args,Path(tmp))
    except Exception as exc:
        parser.exit(1,f'收歌失敗，請檢查輸入檔與工具。{exc}\n')
