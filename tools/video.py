"""MV 影片：壓成遊戲用的規格，並量出影片與音檔的時間差。

規格照〈黑潮之刃〉：720p（直式 720×1280）、H.264 CRF 31、AAC 112k、faststart（moov 在前，邊下載邊播）。
"""
import json
import shutil
import subprocess

import numpy as np

SR = 8000


def probe(path):
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                   'stream=codec_name,width,height', '-of', 'json', str(path)])
    return json.loads(out)['streams'][0]


def faststart(path):
    """moov 在 mdat 之前。"""
    head = path.read_bytes()[:1 << 20]
    moov, mdat = head.find(b'moov'), head.find(b'mdat')
    return moov != -1 and (mdat == -1 or moov < mdat)


def prepare(src, dst, portrait=False):
    info = probe(src)
    w, h = (720, 1280) if portrait else (1280, 720)
    ready = (src.suffix == '.mp4' and info['codec_name'] == 'h264' and info['width'] <= w
             and info['height'] <= h and faststart(src))
    if ready:
        shutil.copyfile(src, dst)
        return
    scale = f'scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-vf', scale, '-c:v', 'libx264',
                    '-preset', 'slow', '-crf', '31', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '112k',
                    '-ac', '2', '-movflags', '+faststart', str(dst)], check=True)


def load(path, seconds=None):
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', str(SR)]
    if seconds:
        cmd += ['-t', str(seconds)]
    raw = subprocess.check_output(cmd + ['-f', 'f32le', '-'])
    return np.frombuffer(raw, '<f4')


def offset(video, audio, seconds=60):
    """影片的聲音比音檔晚幾秒（正值＝影片開頭多出來的秒數，就是 mvOffset）；影片沒有聲音回 None。"""
    try:
        a = load(video, seconds + 10)
    except subprocess.CalledProcessError:
        return None
    if not len(a):
        return None
    b = load(audio, seconds + 10)
    n = 1 << int(np.ceil(np.log2(len(a) + len(b))))
    corr = np.fft.irfft(np.fft.rfft(a, n) * np.conj(np.fft.rfft(b, n)), n)
    lag = int(np.argmax(corr))
    if lag > n // 2:
        lag -= n
    return round(lag / SR, 3)
