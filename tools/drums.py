"""從伴奏估計第一拍，輸出太鼓與全頻起音時間。"""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

BEAT = 60 / 156
HALF = BEAT / 2


def snap(t, offset, half=HALF):
    return round(offset + round((t - offset) / half) * half, 4)


def peaks(wav, low=False):
    sr, hop, size = 11025, 128, 1024
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', str(wav),
                                   '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'])
    frames = np.lib.stride_tricks.sliding_window_view(np.frombuffer(raw, '<f4'), size)[::hop]
    spectrum = abs(np.fft.rfft(frames * np.hanning(size)))
    if low:
        spectrum = spectrum[:, np.fft.rfftfreq(size, 1 / sr) < 200]
    energy = np.log1p(spectrum * 10).sum(1)
    delta = np.maximum(np.diff(energy, prepend=energy[0]), 0)
    flux = delta - np.convolve(delta, np.ones(9) / 9, 'same') * .5
    flux /= flux.max() or 1
    return [(round((i * hop + size / 2) / sr, 4), float(v))
            for i, v in enumerate(flux)
            if v > .08 and v == flux[max(0, i-3):i+4].max()]


def detect(wav, bpm=156):
    beat = 60 / bpm
    hits = peaks(wav, low=True)
    cutoff = np.percentile([v for _, v in hits], 80)
    strong = [(t, v) for t, v in hits if v >= cutoff]
    # 以強度加權的圓平均擬合拍點，避免跨拍邊界的相位被平均到半拍。
    phase = sum(v * np.exp(2j * np.pi * t / beat) for t, v in strong)
    offset = round(float(np.angle(phase) / (2 * np.pi) % 1 * beat), 6)
    drums = {snap(t, offset, beat/2) for t, _ in strong}
    inst = {snap(t, offset, beat/2) for t, v in peaks(wav) if v >= .15} - drums
    return offset, sorted(drums), sorted(inst)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('wav')
    parser.add_argument('out', type=Path)
    parser.add_argument('--bpm', type=float, required=True)
    args = parser.parse_args()
    offset, drums, _ = detect(args.wav, args.bpm)
    args.out.write_text(json.dumps(drums))
    print('offset', offset, '鼓點', len(drums))
