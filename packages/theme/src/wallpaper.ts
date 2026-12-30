import { randomFrom, type Look, type Palette } from '@distrosmith/core';
import { mixRgb, parseHex, type Rgb } from './color.ts';
import { createImage, type Image } from './raster.ts';

export interface Pattern {
  id: string;
  name: string;
}
export const PATTERNS: Pattern[] = [
  { id: 'dunes', name: 'Dunes' },
  { id: 'ridges', name: 'Ridges' },
  { id: 'contours', name: 'Contours' },
  { id: 'bands', name: 'Bands' },
  { id: 'grain', name: 'Grain' },
  { id: 'plain', name: 'Plain' },
];

/** Colours one column. `u` runs from 0 to the aspect ratio, `v` from 0 at the top to 1. */
type Painter = (u: number) => (v: number) => Rgb;

function waves(random: () => number, count: number): (x: number) => number {
  const parts = Array.from({ length: count }, (_, i) => ({
    frequency: (i + 1) * (0.7 + random()),
    phase: random() * 7,
    size: 1 / (i + 1.4),
  }));
  const total = parts.reduce((sum, { size }) => sum + size, 0);
  return (x) =>
    parts.reduce((sum, { frequency, phase, size }) => sum + Math.sin(x * frequency * 2.2 + phase) * size, 0) /
    total;
}

function field(random: () => number): (u: number, v: number) => number {
  const parts = Array.from({ length: 5 }, () => ({
    a: (random() - 0.5) * 7,
    b: (random() - 0.5) * 7,
    phase: random() * 7,
  }));
  return (u, v) =>
    parts.reduce(
      (sum, { a, b, phase }) => sum + Math.sin(u * a + v * b + phase + Math.sin(v * a - u * b)),
      0,
    ) / parts.length;
}

const smooth = (edge: number, value: number, width: number) =>
  Math.min(1, Math.max(0, (value - edge) / width + 0.5));

const painters: Record<string, (palette: Palette, random: () => number, dark: boolean) => Painter> = {
  dunes(palette, random, dark) {
    const [far, near, light] = [palette.accent, palette.background, palette.secondary].map(parseHex) as [
      Rgb,
      Rgb,
      Rgb,
    ];
    const top = mixRgb(near, far, dark ? 0.3 : 0.22);
    const layers = Array.from({ length: 6 }, (_, i) => ({
      line: waves(random, 3),
      base: 0.36 + i * 0.115,
      height: 0.07 + random() * 0.05,
      tone: i / 5,
    }));
    return (u) => {
      const edges = layers.map(({ line, base, height }) => base + line(u) * height);
      return (v) => {
        let colour = mixRgb(top, mixRgb(near, light, 0.35), v * 1.1);
        for (const [i, { tone }] of layers.entries()) {
          const edge = edges[i]!;
          const cover = smooth(edge, v, 0.0016);
          if (cover <= 0) continue;
          const shade = mixRgb(
            mixRgb(far, light, 0.3 * (1 - tone)),
            near,
            (dark ? 0.38 : 0.2) + tone * (dark ? 0.52 : 0.6),
          );
          colour = mixRgb(colour, mixRgb(shade, near, Math.min(1, (v - edge) * 2.2) * 0.5), cover);
        }
        return colour;
      };
    };
  },
  ridges(palette, random, dark) {
    const [far, near, light] = [palette.accent, palette.background, palette.secondary].map(parseHex) as [
      Rgb,
      Rgb,
      Rgb,
    ];
    const layers = Array.from({ length: 5 }, (_, i) => {
      const offset = random() * 10;
      const peaks = Array.from({ length: 14 }, () => random());
      return {
        base: 0.42 + i * 0.13,
        tone: i / 4,
        line: (u: number) => {
          const x = (u * (2.4 + i * 0.5) + offset) % 14;
          const from = Math.floor(x);
          return peaks[from]! + (peaks[(from + 1) % 14]! - peaks[from]!) * (x - from);
        },
      };
    });
    return (u) => {
      const edges = layers.map(({ base, line }) => base - line(u) * 0.2);
      return (v) => {
        let colour = mixRgb(mixRgb(near, far, dark ? 0.24 : 0.14), mixRgb(near, light, 0.5), v * 0.9);
        for (const [i, { tone }] of layers.entries()) {
          const cover = smooth(edges[i]!, v, 0.0018);
          if (cover > 0)
            colour = mixRgb(colour, mixRgb(mixRgb(far, light, 0.2), near, 0.35 + tone * 0.6), cover);
        }
        return colour;
      };
    };
  },
  contours(palette, random, dark) {
    const [ground, ink, light] = [palette.background, palette.accent, palette.secondary].map(parseHex) as [
      Rgb,
      Rgb,
      Rgb,
    ];
    const height = field(random);
    return (u) => (v) => {
      const level = height(u, v) * 9;
      const slope =
        (Math.hypot(
          height(u + 0.002, v) - height(u - 0.002, v),
          height(u, v + 0.002) - height(u, v - 0.002),
        ) *
          9) /
        0.004;
      const distance = Math.abs(level - Math.round(level)) / (slope || 1);
      const major = Math.round(level) % 4 === 0;
      const stroke = 1 - smooth(major ? 0.0014 : 0.0008, distance, 0.0012);
      const base = mixRgb(ground, ink, (dark ? 0.07 : 0.05) * (height(u, v) + 1));
      return mixRgb(base, major ? light : ink, stroke * (major ? 0.75 : 0.42));
    };
  },
  bands(palette, random) {
    const colours = [
      palette.background,
      palette.raised,
      palette.accent,
      palette.secondary,
      palette.background,
    ].map(parseHex);
    const angle = 0.45 + random() * 0.4;
    const bend = waves(random, 2);
    return (u) => (v) => {
      const at = (u * angle + v + bend(v * 1.4 + u * 0.3) * 0.16) * 2.1;
      const index = Math.floor(at);
      const colour = (i: number) => colours[((i % colours.length) + colours.length) % colours.length]!;
      return mixRgb(colour(index), colour(index + 1), smooth(0.5, at - index, 0.004));
    };
  },
  grain(palette, random) {
    const [ground, accent, light] = [palette.background, palette.accent, palette.secondary].map(parseHex) as [
      Rgb,
      Rgb,
      Rgb,
    ];
    const height = field(random);
    return (u) => (v) => {
      const speckle = Math.abs(Math.sin(u * 12989.8 + v * 78233.1) * 43758.5453) % 1;
      const amount = Math.min(1, Math.max(0, height(u, v) * 0.6 + 0.4));
      return mixRgb(mixRgb(ground, accent, amount * 0.6), light, speckle < amount * 0.3 ? 0.25 : 0);
    };
  },
  plain(palette) {
    const [ground, accent] = [palette.background, palette.accent].map(parseHex) as [Rgb, Rgb];
    return (u) => (v) =>
      mixRgb(ground, accent, 0.05 + 0.16 * (1 - Math.min(1, Math.hypot(u - 0.9, v - 0.45))));
  },
};

export function renderWallpaper(
  wallpaper: Pick<Look['wallpaper'], 'pattern' | 'seed'>,
  palette: Palette,
  width: number,
  height: number,
  dark = true,
): Image {
  const image = createImage(width, height);
  const painter = (painters[wallpaper.pattern] ?? painters.dunes!)(
    palette,
    randomFrom(wallpaper.seed * 7919 + 13),
    dark,
  );
  for (let x = 0; x < width; x++) {
    const colourAt = painter(x / height);
    for (let y = 0; y < height; y++) {
      const offset = (y * width + x) * 4;
      const [r, g, b] = colourAt(y / height);
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  return image;
}
