export interface SoundTheme {
  id: string;
  name: string;
  summary: string;
}
export const SOUND_THEMES: SoundTheme[] = [
  { id: 'generated-soft', name: 'Soft', summary: 'Rounded tones with a slow fade' },
  { id: 'generated-wood', name: 'Wood', summary: 'Short, dry knocks' },
  { id: 'generated-glass', name: 'Glass', summary: 'Bright, ringing notes' },
];

type Note = [semitones: number, start: number];
/** Freedesktop sound names, with their notes relative to A4. */
const EVENTS: Record<string, Note[]> = {
  'desktop-login': [
    [-9, 0],
    [-5, 0.12],
    [-2, 0.24],
    [3, 0.38],
  ],
  'desktop-logout': [
    [3, 0],
    [-2, 0.12],
    [-9, 0.26],
  ],
  'message-new-instant': [
    [3, 0],
    [10, 0.09],
  ],
  'dialog-information': [[3, 0]],
  'dialog-warning': [
    [0, 0],
    [0, 0.16],
  ],
  'dialog-error': [
    [-7, 0],
    [-10, 0.14],
  ],
  bell: [[7, 0]],
  'device-added': [
    [-2, 0],
    [5, 0.1],
  ],
  'device-removed': [
    [5, 0],
    [-2, 0.1],
  ],
  complete: [
    [0, 0],
    [4, 0.1],
    [7, 0.2],
  ],
  'audio-volume-change': [[7, 0]],
  'trash-empty': [
    [-5, 0],
    [-8, 0.07],
    [-12, 0.14],
  ],
  'screen-capture': [
    [12, 0],
    [5, 0.05],
  ],
  'power-plug': [
    [-2, 0],
    [2, 0.08],
    [5, 0.16],
  ],
};
export const SOUND_EVENTS = Object.keys(EVENTS);

const VOICES: Record<
  string,
  { decay: number; partials: Array<[ratio: number, level: number]>; attack: number }
> = {
  'generated-soft': {
    decay: 5,
    attack: 0.02,
    partials: [
      [1, 1],
      [2, 0.18],
      [3, 0.04],
    ],
  },
  'generated-wood': {
    decay: 26,
    attack: 0.001,
    partials: [
      [1, 1],
      [2.71, 0.4],
      [5.1, 0.16],
    ],
  },
  'generated-glass': {
    decay: 7,
    attack: 0.003,
    partials: [
      [1, 0.8],
      [2.76, 0.42],
      [5.4, 0.22],
      [8.9, 0.08],
    ],
  },
};
const RATE = 44100;

export function renderSound(theme: string, event: string): Uint8Array {
  const voice = VOICES[theme] ?? VOICES['generated-soft']!;
  const notes = EVENTS[event] ?? EVENTS.bell!;
  const length = notes.at(-1)![1] + 5 / voice.decay + 0.05;
  const samples = new Int16Array(Math.ceil(length * RATE));
  for (let i = 0; i < samples.length; i++) {
    let value = 0;
    for (const [semitones, start] of notes) {
      const t = i / RATE - start;
      if (t < 0) continue;
      const envelope = Math.min(1, t / voice.attack) * Math.exp(-t * voice.decay);
      const frequency = 440 * 2 ** (semitones / 12);
      for (const [ratio, level] of voice.partials)
        value +=
          Math.sin(2 * Math.PI * frequency * ratio * t) *
          level *
          envelope *
          Math.exp(-t * voice.decay * (ratio - 1) * 0.3);
    }
    samples[i] = Math.tanh(value * 0.32) * 26000;
  }
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) =>
    [...value].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, sample, true));
  return bytes;
}
