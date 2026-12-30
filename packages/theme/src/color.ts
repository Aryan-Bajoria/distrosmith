import type { Palette, PalettePair } from '@distrosmith/core';

export type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb {
  const digits = hex.replace('#', '');
  const full =
    digits.length < 6 ? [...digits.slice(0, 3)].map((digit) => digit + digit).join('') : digits.slice(0, 6);
  return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16)) as Rgb;
}

const byte = (value: number) => Math.round(Math.min(255, Math.max(0, value)));
export const toHex = (rgb: Rgb): string =>
  `#${rgb.map((channel) => byte(channel).toString(16).padStart(2, '0')).join('')}`;
export const bare = (hex: string): string => hex.replace('#', '');
export const rgbList = (hex: string): string => parseHex(hex).join(',');
export const rgba = (hex: string, alpha: number): string =>
  `rgba(${parseHex(hex).join(', ')}, ${round(alpha, 3)})`;
export const hexAlpha = (hex: string, alpha: number): string =>
  bare(hex) +
  byte(alpha * 255)
    .toString(16)
    .padStart(2, '0');
export const round = (value: number, digits = 2): number => Number(value.toFixed(digits));

export const mixRgb = (a: Rgb, b: Rgb, amount: number): Rgb => [
  a[0] + (b[0] - a[0]) * amount,
  a[1] + (b[1] - a[1]) * amount,
  a[2] + (b[2] - a[2]) * amount,
];
export const mix = (a: string, b: string, amount: number): string =>
  toHex(mixRgb(parseHex(a), parseHex(b), amount));

const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
const gamma = (channel: number) =>
  channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map((channel) => linear(channel / 255)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

export function toOklch(hex: string): Oklch {
  const [r, g, b] = parseHex(hex).map((channel) => linear(channel / 255)) as Rgb;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(A, B),
    h: (Math.atan2(B, A) * 180) / Math.PI,
  };
}

function oklchToLinear({ l, c, h }: Oklch): Rgb {
  const [A, B] = [c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];
  const L = (l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const M = (l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const S = (l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

/** Reduces chroma until the colour fits sRGB, keeping lightness and hue. */
export function fromOklch(colour: Oklch): string {
  let { c } = colour;
  let rgb = oklchToLinear(colour);
  while (c > 0.001 && rgb.some((channel) => channel < -0.001 || channel > 1.001)) {
    c *= 0.94;
    rgb = oklchToLinear({ ...colour, c });
  }
  return toHex(rgb.map((channel) => gamma(Math.max(0, channel)) * 255) as Rgb);
}

/** Moves a colour's lightness until it is readable on `background`. */
export function ensureContrast(hex: string, background: string, minimum: number): string {
  const direction = luminance(background) > 0.18 ? -0.01 : 0.01;
  let colour = toOklch(hex);
  let result = hex;
  while (contrast(result, background) < minimum && colour.l > 0 && colour.l < 1) {
    colour = { ...colour, l: colour.l + direction };
    result = fromOklch(colour);
  }
  return result;
}

const readableOn = (background: string) =>
  contrast('#ffffff', background) >= contrast('#0b0d0e', background) ? '#ffffff' : '#0b0d0e';

export type Harmony = 'analogous' | 'complement' | 'triad' | 'single';
const HARMONY_ANGLE: Record<Harmony, number> = { analogous: 35, complement: 180, triad: 120, single: 0 };
const HUES = { red: 25, green: 148, yellow: 90, blue: 255, magenta: 322, cyan: 205 };

/** Builds a complete dark and light palette from one colour. Text always meets WCAG AA. */
export function generatePalette(
  seed: string,
  harmony: Harmony = 'complement',
  tint = 0.5,
  name = 'Generated',
): PalettePair {
  const { h, c } = toOklch(seed);
  const chroma = Math.max(0.03, Math.min(c, 0.2));
  const build = (dark: boolean): Palette => {
    const neutral = (l: number, scale = 1) => fromOklch({ l, c: 0.03 * tint * scale, h });
    const background = neutral(dark ? 0.2 : 0.97, dark ? 1 : 0.35);
    const surface = neutral(dark ? 0.24 : 1, dark ? 1 : 0);
    const raised = neutral(dark ? 0.3 : 0.93, dark ? 1.1 : 0.6);
    const signal = (hue: number, strength = 0.13) =>
      ensureContrast(fromOklch({ l: dark ? 0.75 : 0.5, c: strength, h: hue }), surface, 4.5);
    const accent = ensureContrast(fromOklch({ l: dark ? 0.76 : 0.5, c: chroma, h }), surface, 4.5);
    return {
      background,
      surface,
      raised,
      border: neutral(dark ? 0.38 : 0.86, dark ? 1.1 : 0.7),
      text: ensureContrast(neutral(dark ? 0.94 : 0.26, 0.5), raised, 7),
      muted: ensureContrast(neutral(dark ? 0.72 : 0.5), raised, 4.5),
      accent,
      accentText: readableOn(accent),
      secondary: signal(h + HARMONY_ANGLE[harmony], Math.max(0.08, chroma * 0.9)),
      red: signal(HUES.red, 0.16),
      green: signal(HUES.green),
      yellow: signal(HUES.yellow, 0.12),
      blue: signal(HUES.blue),
      magenta: signal(HUES.magenta),
      cyan: signal(HUES.cyan, 0.1),
    };
  };
  return { name, dark: build(true), light: build(false) };
}

/** Most prominent saturated colours in an image, strongest first. */
export function extractColours(pixels: Uint8Array | Uint8ClampedArray, count = 5): string[] {
  const buckets = new Map<number, { sum: Rgb; weight: number }>();
  const step = Math.max(4, Math.floor(pixels.length / 4 / 12000) * 4);
  for (let i = 0; i + 3 < pixels.length; i += step) {
    if (pixels[i + 3]! < 128) continue;
    const rgb: Rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    const key = rgb.reduce((value, channel) => (value << 4) | (channel >> 4), 0);
    const saturation = Math.max(...rgb) - Math.min(...rgb);
    const bucket = buckets.get(key) ?? { sum: [0, 0, 0], weight: 0 };
    const weight = 1 + saturation / 24;
    bucket.sum = bucket.sum.map((value, channel) => value + rgb[channel]! * weight) as Rgb;
    bucket.weight += weight;
    buckets.set(key, bucket);
  }
  const ranked = [...buckets.values()]
    .sort((a, b) => b.weight - a.weight)
    .map(({ sum, weight }) => sum.map((value) => value / weight) as Rgb);
  const chosen: Rgb[] = [];
  for (const candidate of ranked) {
    if (chosen.every((other) => Math.hypot(...other.map((value, i) => value - candidate[i]!)) > 48))
      chosen.push(candidate);
    if (chosen.length === count) break;
  }
  return chosen.map(toHex);
}
