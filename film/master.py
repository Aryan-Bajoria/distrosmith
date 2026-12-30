"""Mixes the stems from audio.py and writes the finished track."""
import sys
import wave
import numpy as np

SR, DURATION = 48000, 60.0
stems = np.load('stems.npz')
N = len(stems['drums'])
LEVELS = dict(air=0.0, trim=1.0, drums=0.95, bass=0.9, pad=1.0, arp=1.0, lead=1.0, fx=1.0, delay=0.8, wet=1.0)
LEVELS.update({k: float(v) for k, v in (pair.split('=') for pair in sys.argv[3:])})
duck = stems['sidechain'][:, None]
DUCKING = dict(bass=0.0, pad=0.35, arp=0.6, lead=0.5)
gap = np.ones(N)
a, b = int(45.5 * SR), int(46.0 * SR)
gap[a:b] = 0.2  # everything but the tails drops away just before the hit
gap[a - 2400:a] = np.linspace(1, 0.2, 2400)
mix = np.zeros((N, 2))
for name in ('drums', 'bass', 'pad', 'arp', 'lead'):
    floor = DUCKING.get(name, 1.0)
    part = stems[name] * (floor + (1 - floor) * duck) * gap[:, None] * LEVELS[name]
    mix += part
    if '-v' in sys.argv[3:] or True:
        seg = part[16 * SR:24 * SR]; drop = part[46 * SR:54 * SR]
        print(f"{name:6s} groove rms {np.sqrt(np.mean(seg ** 2)):.3f} peak {np.max(np.abs(seg)):.2f} | drop rms {np.sqrt(np.mean(drop ** 2)):.3f} peak {np.max(np.abs(drop)):.2f}")
for name in ('fx', 'delay', 'wet'):
    part = stems[name] * LEVELS[name]
    mix += part
    print(f"{name:6s} rms {np.sqrt(np.mean(part ** 2)):.3f} peak {np.max(np.abs(part)):.2f}")
spectrum = np.fft.rfft(mix, axis=0)
freqs = np.fft.rfftfreq(N, 1 / SR)
shelf = 1 + (10 ** (LEVELS['air'] / 20) - 1) / (1 + (4500 / np.maximum(freqs, 1)) ** 2)  # lifts the top octaves
mix = np.fft.irfft(spectrum * ((1 - 1 / np.sqrt(1 + (freqs / 34) ** 6)) * shelf)[:, None], N, axis=0)
time = np.arange(N) / SR
# the last act should land louder than what came before it
ACTS = [(0, 1.0), (7.9, 1.0), (8.1, 0.8), (35.9, 0.8), (36.1, 0.74), (40, 0.74), (45.4, 0.9), (45.95, 0.9), (46.0, 1.0), (60, 1.0)]
mix *= np.interp(time, [t for t, _ in ACTS], [g for _, g in ACTS])[:, None]
mix *= np.clip(time / 0.05, 0, 1)[:, None]
mix *= (np.clip((DURATION - 0.05 - time) / 1.1, 0, 1) ** 1.5)[:, None]
drive = float(sys.argv[2])
print('premix peak', round(float(np.max(np.abs(mix))), 2), 'rms', round(float(np.sqrt(np.mean(mix ** 2))), 3))
mix = np.tanh(mix * drive) / np.tanh(drive)
mix *= min(0.89 / np.max(np.abs(mix)), LEVELS.get('trim', 1.0))
with wave.open(sys.argv[1], 'wb') as out:
    out.setnchannels(2); out.setsampwidth(2); out.setframerate(SR)
    out.writeframes((mix * 32767).astype('<i2').tobytes())
