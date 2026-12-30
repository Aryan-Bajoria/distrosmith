"""Soundtrack for the Distrosmith film: 120 BPM, synthesised from scratch. Times match video.js."""
import sys
import wave
import numpy as np

SR = 48000
DURATION = 60.0
N = int(SR * DURATION)
BEAT = 0.5
rng = np.random.default_rng(7)


def hz(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def bus():
    return np.zeros((N, 2))


def add(target, start, signal, gain=1.0, pan=0.0):
    """Mixes a mono or stereo signal into a bus at a time in seconds."""
    i = int(round(start * SR))
    if i >= N or i + len(signal) <= 0:
        return
    signal = signal[max(0, -i):][: N - max(i, 0)]
    i = max(i, 0)
    if signal.ndim == 1:
        angle = (pan + 1) * np.pi / 4
        signal = np.stack([signal * np.cos(angle), signal * np.sin(angle)], axis=1) * 1.4142
    target[i:i + len(signal)] += signal * gain


def spectrum_filter(signal, response):
    spectrum = np.fft.rfft(signal, axis=0)
    freqs = np.fft.rfftfreq(len(signal), 1 / SR)
    gain = response(freqs)
    return np.fft.irfft(spectrum * (gain if signal.ndim == 1 else gain[:, None]), len(signal), axis=0)


def lowpass(cutoff, order=2):
    return lambda f: 1 / np.sqrt(1 + (f / cutoff) ** (2 * order))


def highpass(cutoff, order=2):
    return lambda f: 1 - 1 / np.sqrt(1 + (f / cutoff) ** (2 * order))


def bandpass(low, high):
    return lambda f: highpass(low)(f) * lowpass(high)(f)


def envelope(n, attack, release, curve=1.0):
    t = np.arange(n) / SR
    total = n / SR
    return np.clip(t / max(attack, 1e-4), 0, 1) ** curve * np.clip((total - t) / max(release, 1e-4), 0, 1)


def saw(freq, seconds, cutoff, voices=1, detune=0.0, slope=4):
    """Band-limited saw built from harmonics, each scaled by a low-pass that may change over time."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for voice in range(voices):
        spread = 0 if voices == 1 else (voice / (voices - 1) * 2 - 1)
        f = freq * (1 + detune * spread)
        mono = np.zeros(n)
        peak = np.max(cutoff) if np.ndim(cutoff) else cutoff
        for k in range(1, min(int(SR * 0.45 / f), 64) + 1):
            if 1 / np.sqrt(1 + (k * f / peak) ** slope) / k < 0.002:
                break
            mono += np.sin(2 * np.pi * k * f * t + rng.uniform(0, 6.28)) / (k * np.sqrt(1 + (k * f / cutoff) ** slope))
        angle = (spread * 0.7 + 1) * np.pi / 4
        out[:, 0] += mono * np.cos(angle)
        out[:, 1] += mono * np.sin(angle)
    return out / np.sqrt(voices)


def bell(note, seconds=0.9, bright=0.35):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    f = hz(note)
    return (np.sin(2 * np.pi * f * t) + bright * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t / 0.08) + 0.25 * np.sin(2 * np.pi * f * 2 * t) * np.exp(-t / 0.2)) * np.exp(-t / (seconds * 0.28)) * np.clip(t / 0.002, 0, 1)


def keys(note, seconds=2.2):
    """Soft felt-piano tone for the opening lines."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    f = hz(note)
    tone = sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (1.2 + k * 1.1)) / k ** 1.6 for k in range(1, 7))
    return tone * np.clip(t / 0.006, 0, 1)


def noise(seconds):
    return rng.standard_normal(int(seconds * SR))


def whoosh(seconds, low=300, high=7000, bands=7):
    """A noise sweep: narrow bands of noise that take turns, low to high."""
    n = int(seconds * SR)
    t = np.linspace(0, 1, n)
    source = np.fft.rfft(rng.standard_normal(n))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    out = np.zeros(n)
    edges = np.geomspace(low, high, bands + 1)
    for i in range(bands):
        band = np.fft.irfft(source * bandpass(edges[i], edges[i + 1])(freqs), n)
        out += band * np.exp(-((t - (0.2 + 0.6 * i / (bands - 1))) / 0.2) ** 2)
    out *= np.sin(np.pi * t) ** 1.5
    return out / np.max(np.abs(out))


def swept(seconds, left_first=True):
    mono = whoosh(seconds)
    pan = np.linspace(-0.8, 0.8, len(mono)) * (1 if left_first else -1)
    angle = (pan + 1) * np.pi / 4
    return np.stack([mono * np.cos(angle), mono * np.sin(angle)], axis=1)


# ---------- drum sounds ----------
def make_kick():
    t = np.arange(int(0.5 * SR)) / SR
    phase = 2 * np.pi * np.cumsum(46 + 120 * np.exp(-t / 0.032)) / SR
    body = np.sin(phase) * np.exp(-t / 0.2)
    click = spectrum_filter(noise(0.5), highpass(1800)) * np.exp(-t / 0.003) * 0.25
    return np.tanh((body + click) * 1.6) * envelope(len(t), 0.001, 0.05)


def make_hat(decay):
    t = np.arange(int(max(0.06, decay * 6) * SR)) / SR
    return spectrum_filter(noise(len(t) / SR), highpass(7500, 3)) * np.exp(-t / decay)


def make_clap():
    t = np.arange(int(0.4 * SR)) / SR
    shape = sum(np.exp(-np.clip(t - d, 0, None) / 0.007) * (t >= d) for d in (0, 0.011, 0.023)) * 0.6 + np.exp(-t / 0.085) * (t >= 0.023)
    return spectrum_filter(noise(0.4), bandpass(900, 5200)) * shape


def make_snare(pitch=190):
    t = np.arange(int(0.2 * SR)) / SR
    return (spectrum_filter(noise(0.2), bandpass(1400, 7000)) * 0.8 + np.sin(2 * np.pi * pitch * t) * 0.7) * np.exp(-t / 0.045)


def impact(seconds=3.0):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    sub = np.sin(2 * np.pi * np.cumsum(36 + 70 * np.exp(-t / 0.09)) / SR) * np.exp(-t / 0.55)
    crash = spectrum_filter(noise(seconds), lowpass(3800)) * np.exp(-t / 0.35) * 0.5
    air = spectrum_filter(noise(seconds), highpass(5000)) * np.exp(-t / 0.9) * 0.12
    return np.tanh(sub * 1.5) + crash + air


KICK, HAT, OPEN_HAT, CLAP = make_kick(), make_hat(0.022), make_hat(0.11), make_clap()

# ---------- harmony ----------
CHORDS = {
    'Dm': dict(root=38, pad=[50, 53, 57, 60, 64]),
    'Bb': dict(root=34, pad=[46, 53, 57, 62, 65]),
    'F': dict(root=41, pad=[53, 57, 60, 64, 67]),
    'C': dict(root=36, pad=[48, 55, 60, 62, 64]),
}
PROGRESSION = [(0, 8, 'Dm'), (8, 12, 'Dm'), (12, 16, 'Bb'), (16, 20, 'F'), (20, 24, 'C'), (24, 28, 'Dm'), (28, 32, 'Bb'), (32, 36, 'F'), (36, 40, 'Bb'),
               (40, 46, 'C'), (46, 48, 'Dm'), (48, 50, 'Bb'), (50, 52, 'F'), (52, 54, 'C'), (54, 60, 'F')]


def chord_at(time):
    return next(CHORDS[name] for start, end, name in PROGRESSION if start <= time < end)


def section(time, table):
    """Value from [(start, value), ...] for the section a time falls in."""
    return [value for start, value in table if start <= time][-1]


# ---------- events shared with the picture ----------
CLICKS = [(10, 81), (11, 84), (12, 86), (13, 89), (15.5, 74), (18, 81), (19, 84), (20, 89), (21, 91), (23.5, 72), (26, 86), (27, 89), (28, 91), (29, 93), (30, 98)]
CAMERA_MOVES = [(9.2, 1.0, 0.16), (14.2, 1.0, 0.13), (16.5, 1.0, 0.15), (21.25, 1.0, 0.2), (22.5, 0.9, 0.14), (24.4, 1.0, 0.15), (30.4, 0.8, 0.22), (40.1, 1.0, 0.2)]
STAGE_START, STAGE_STEP, STAGES = 40.75, 0.375, 12
BUILD_DONE = STAGE_START + STAGES * STAGE_STEP

drums, bass, pad, arp, lead, fx, reverb_send, delay_send = (bus() for _ in range(8))

# ---------- pad ----------
for start, end, name in PROGRESSION:
    level = section(start, [(0, 0.05), (6, 0.085), (8, 0.075), (24, 0.085), (36, 0.07), (40, 0.075), (46, 0.1), (54, 0.11)])
    cutoff = section(start, [(0, 500), (6, 1400), (8, 950), (16, 1150), (24, 1500), (36, 900), (40, 1300), (46, 2400), (54, 2000)])
    seconds = end - start + 0.6
    n = int(seconds * SR)
    t = np.arange(n) / SR
    sweep = cutoff * (0.55 + 0.45 * np.clip(t / (4.0 if start == 0 else 0.8), 0, 1)) * (1 + (t / seconds) * (1.2 if name == 'C' and start == 40 else 0))
    shape = envelope(n, 3.5 if start == 0 else 0.35, 0.6 if start < 54 else 5.0)
    for note in CHORDS[name]['pad']:
        voice = saw(hz(note), seconds, sweep, voices=3, detune=0.0045) * shape[:, None]
        add(pad, start, voice, level)
        add(reverb_send, start, voice, level * 0.35)

# ---------- drums ----------
kicks = [t for t in np.arange(8, 36, BEAT)] + [36.0] + [t for t in np.arange(40, 45.01, BEAT)] + [t for t in np.arange(46, 54, BEAT)]
for t in kicks:
    add(drums, t, KICK, section(t, [(0, 0.8), (16, 0.9), (36, 0.55), (40, 0.8), (46, 1.0)]))
for t in np.arange(8, 54, BEAT / 4):
    if 36 <= t < 40 and (t * 4) % 2 or 45.5 <= t < 46:
        continue
    step = int(round(t * 8)) % 4
    busy = (16 <= t < 36) or t >= 46
    if step == 2:
        add(drums, t, HAT, 0.2 if t < 40 or t >= 46 else 0.12, 0.25)
    elif busy or step == 0 and t >= 40:
        add(drums, t, HAT, 0.07 + 0.03 * (step == 0), -0.3 if step == 1 else 0.3)
    if step == 2 and ((24 <= t < 36) or t >= 46):
        add(drums, t, OPEN_HAT, 0.1 if t < 46 else 0.15, -0.2)
for bar in np.arange(16, 54, 2.0):
    if 36 <= bar < 46:
        continue
    for offset in (0.5, 1.5):
        add(drums, bar + offset, CLAP, 0.3 if bar < 46 else 0.4)
        add(reverb_send, bar + offset, CLAP, 0.09)
# roll into the drop: eighths, then sixteenths, then thirty-seconds
roll = list(np.arange(42, 44, 0.25)) + list(np.arange(44, 45, 0.125)) + list(np.arange(45, 45.5, 0.0625))
for i, t in enumerate(roll):
    rise = i / len(roll)
    add(drums, t, make_snare(180 + 140 * rise), 0.08 + 0.3 * rise ** 1.5, 0.3 * np.sin(i))
for t, gain in ((7.5, 0.2), (7.75, 0.28), (15.75, 0.25), (23.75, 0.25)):
    add(drums, t, make_snare(), gain)

sidechain = np.ones(N)
for t in kicks:
    i = int(t * SR)
    span = np.arange(min(int(0.42 * SR), N - i)) / SR
    sidechain[i:i + len(span)] = np.minimum(sidechain[i:i + len(span)], 1 - 0.6 * np.exp(-span / 0.1))

# ---------- bass ----------
BASS_STEPS = [(0, 0, 0.3), (3, 0, 0.2), (6, 12, 0.2), (8, 0, 0.3), (11, 0, 0.2), (14, 7, 0.22)]
for bar in np.arange(8, 54, 2.0):
    if 36 <= bar < 40:
        add(bass, bar, saw(hz(chord_at(bar)['root']), 2.0, 220)[:, 0] * envelope(2 * SR, 0.05, 0.4), 0.3)
        continue
    for step, interval, length in BASS_STEPS:
        t = bar + step * BEAT / 4
        if t >= 45.5 and t < 46:
            continue
        n = int(length * SR)
        cutoff = 180 + section(t, [(0, 500), (24, 800), (40, 700), (46, 1300)]) * np.exp(-np.arange(n) / SR / 0.09)
        note = saw(hz(chord_at(t)['root'] + interval), length, cutoff)[:, 0] + 0.8 * np.sin(2 * np.pi * hz(chord_at(t)['root']) * np.arange(n) / SR)
        add(bass, t, note * envelope(n, 0.004, 0.06), 0.3)

# ---------- arpeggio ----------
ARP_ORDER = [0, 2, 4, 2, 1, 3, 4, 3]
for i, t in enumerate(np.arange(8, 58, BEAT / 4)):
    if 45.5 <= t < 46:
        continue
    tones = chord_at(t)['pad']
    note = tones[ARP_ORDER[i % 8]] + 12 + (12 if t >= 46 and i % 8 in (2, 5) else 0)
    bright = section(t, [(0, 1300), (16, 2400), (24, 3800), (36, 1500), (40, 2000), (46, 6500), (54, 3000)])
    if 40 <= t < 46:
        bright *= 1 + (t - 40) / 2.2
    level = section(t, [(0, 0.085), (16, 0.11), (24, 0.13), (36, 0.09), (40, 0.11), (46, 0.15), (54, 0.11)]) * (1.25 if i % 4 == 0 else 0.85)
    if t >= 54:
        level *= max(0, 1 - (t - 54) / 4)
    n = int(0.22 * SR)
    cutoff = 380 + bright * np.exp(-np.arange(n) / SR / 0.055)
    voice = saw(hz(note), 0.22, cutoff, voices=2, detune=0.003) * envelope(n, 0.002, 0.08)[:, None]
    pan = 0.45 * np.sin(i * 1.7)
    add(arp, t, voice * np.array([1 - pan, 1 + pan]), level)
    add(delay_send, t, voice[:, 0], level * 0.5)
    add(reverb_send, t, voice, level * 0.2)

# ---------- chord stabs and melody for the last act ----------
for bar in np.arange(46, 54, 2.0):
    for offset in (0, 0.75, 1.5):
        t = bar + offset
        n = int(0.42 * SR)
        cutoff = 900 + 6500 * np.exp(-np.arange(n) / SR / 0.11)
        for note in chord_at(t)['pad'][1:]:
            voice = saw(hz(note + 12), 0.42, cutoff, voices=5, detune=0.007) * envelope(n, 0.003, 0.12)[:, None]
            add(lead, t, voice, 0.075)
            add(reverb_send, t, voice, 0.03)
MELODY = [(46, 81), (47, 77), (47.5, 76), (48, 86), (49, 84), (49.5, 82), (50, 84), (51, 81), (51.5, 79), (52, 79), (52.5, 76), (53, 74), (53.5, 76)]
for t, note in MELODY:
    tone = bell(note, 1.1, 0.2)
    add(lead, t, tone, 0.12, 0.1)
    add(delay_send, t, tone, 0.07)
    add(reverb_send, t, tone, 0.07)
for start, seconds in ((6, 4.0), (54, 6.0)):
    n = int(seconds * SR)
    cutoff = 700 + 6000 * np.exp(-np.arange(n) / SR / 0.6)
    for note in chord_at(start)['pad']:
        voice = saw(hz(note + 12), seconds, cutoff, voices=5, detune=0.006) * envelope(n, 0.004, seconds * 0.7)[:, None]
        add(lead, start, voice, 0.085)
        add(reverb_send, start, voice, 0.06)

# ---------- opening ----------
for t, notes, gain in ((0.5, (50, 57), 0.34), (2.0, (48, 53, 60), 0.3), (4.0, (62,), 0.36), (4.5, (65,), 0.4), (5.0, (69, 74), 0.44)):
    for note in notes:
        tone = keys(note)
        add(fx, t, tone, gain, 0.15 * (note % 3 - 1))
        add(reverb_send, t, tone, gain * 0.6)
add(fx, 5.05, swept(0.7), 0.1)
swell = spectrum_filter(noise(1.3), bandpass(500, 9000)) * np.linspace(0, 1, int(1.3 * SR)) ** 3.5
add(fx, 4.7, swell, 0.22)
add(reverb_send, 4.7, swell, 0.1)

# ---------- hits ----------
for t, gain in ((6.0, 0.9), (46.0, 1.0), (54.0, 0.95), (50.0, 0.35)):
    hit = impact()
    add(fx, t, hit, gain * 0.62)
    add(reverb_send, t, hit, gain * 0.16)
for t in (6.0, 54.0):
    for i, note in enumerate((86, 93, 98, 101)):
        tone = bell(note, 2.4, 0.1)
        add(fx, t + 0.06 * i, tone, 0.055, 0.5 * (-1) ** i)
        add(reverb_send, t + 0.06 * i, tone, 0.08)

# ---------- movement ----------
add(fx, 7.35, swept(0.9, False), 0.16)
add(fx, 7.85, swept(1.1), 0.22)
for i, (t, seconds, gain) in enumerate(CAMERA_MOVES):
    add(fx, t - 0.05, swept(seconds + 0.1, i % 2 == 0), gain)
for i in range(5):
    add(fx, 30.55 + i - (0 if i == 0 else 0.42), swept(0.75, True), 0.2)
add(fx, 35.5, swept(0.7, False), 0.2)
add(fx, 35.9, swept(1.0), 0.24)
add(fx, 53.7, swept(0.6), 0.2)

# ---------- interface sounds ----------
def click(t, note, gain=1.0):
    n = int(0.05 * SR)
    span = np.arange(n) / SR
    thunk = np.sin(2 * np.pi * np.cumsum(90 + 160 * np.exp(-span / 0.008)) / SR) * np.exp(-span / 0.014)
    tick = spectrum_filter(noise(0.05), highpass(2500)) * np.exp(-span / 0.0025) * 0.5
    add(fx, t, thunk + tick, 0.4 * gain)
    tone = bell(note, 0.7, 0.3)
    add(fx, t + 0.012, tone, 0.14 * gain, 0.2)
    add(reverb_send, t + 0.012, tone, 0.1 * gain)
    add(delay_send, t + 0.012, tone, 0.04 * gain)


for t, note in CLICKS:
    click(t, note)
for t, note in ((36.7, 50), (36.95, 51)):  # the problem is pointed out
    tone = keys(note, 1.2)
    add(fx, t, tone, 0.34)
    add(reverb_send, t, tone, 0.14)
click(38.0, 82, 0.9)
for i, note in enumerate((74, 77, 82, 86)):  # and fixed
    tone = bell(note, 1.2, 0.2)
    add(fx, 38.03 + i * 0.07, tone, 0.13, 0.3 * (-1) ** i)
    add(reverb_send, 38.03 + i * 0.07, tone, 0.1)
click(40.0, 72, 1.2)
SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96, 98]
for i in range(STAGES):
    t = STAGE_START + (i + 1) * STAGE_STEP
    tone = bell(SCALE[i], 0.45, 0.4)
    add(fx, t, tone, 0.1 + 0.006 * i, 0.5 * np.sin(i * 2.1))
    add(reverb_send, t, tone, 0.06)
for i, note in enumerate((84, 88, 91, 96)):
    tone = bell(note, 1.6, 0.15)
    add(fx, BUILD_DONE + 0.01 + i * 0.05, tone, 0.12, 0.4 * (-1) ** i)
    add(reverb_send, BUILD_DONE + 0.01 + i * 0.05, tone, 0.12)

# ---------- tension before the last act ----------
n = int(5.4 * SR)
t = np.linspace(0, 1, n)
riser_noise = np.zeros(n)
source = np.fft.rfft(rng.standard_normal(n))
freqs = np.fft.rfftfreq(n, 1 / SR)
edges = np.geomspace(250, 11000, 10)
for i in range(9):
    riser_noise += np.fft.irfft(source * bandpass(edges[i], edges[i + 1])(freqs), n) * np.exp(-((t - (0.15 + 0.85 * i / 8)) / 0.22) ** 2)
riser_noise *= t ** 2
add(fx, 40.1, riser_noise / np.max(np.abs(riser_noise)), 0.2)
glide = np.sin(2 * np.pi * np.cumsum(160 * 2 ** (3.2 * t ** 1.6)) / SR) * t ** 2.2
add(fx, 40.1, glide, 0.05)
add(reverb_send, 40.1, glide, 0.04)
reverse = spectrum_filter(noise(0.9), highpass(3000)) * np.linspace(0, 1, int(0.9 * SR)) ** 5
add(fx, 45.1, reverse, 0.3)

# ---------- space ----------
delay = np.zeros((N, 2))
shift = int(0.375 * SR)
for repeat in range(1, 6):
    side = repeat % 2
    delay[repeat * shift:, side] += delay_send[:N - repeat * shift, 0] * 0.55 ** repeat * 1.3
delay = spectrum_filter(delay, bandpass(350, 5500))

length = int(3.0 * SR)
span = np.arange(length) / SR
impulse = rng.standard_normal((length, 2)) * np.exp(-span / 0.5)[:, None] * (span > 0.012)[:, None]
impulse = spectrum_filter(impulse, bandpass(220, 6500))
size = 1 << int(np.ceil(np.log2(N + length)))
wet = np.fft.irfft(np.fft.rfft(reverb_send + delay * 0.3, size, axis=0) * np.fft.rfft(impulse, size, axis=0), size, axis=0)[:N]
wet *= 0.05

np.savez('stems.npz', **{k: v.astype(np.float32) for k, v in dict(drums=drums, bass=bass, pad=pad, arp=arp, lead=lead, fx=fx, delay=delay, wet=wet, sidechain=sidechain).items()})
