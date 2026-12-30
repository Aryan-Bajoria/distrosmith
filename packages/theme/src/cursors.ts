import { contrast, parseHex } from './color.ts';
import type { Palette } from '@distrosmith/core';
import {
  circle,
  concat,
  createImage,
  grow,
  line,
  paint,
  polygon,
  ring,
  union,
  type Image,
  type Shape,
} from './raster.ts';

interface CursorSpec {
  hotspot: [number, number];
  shape: Shape;
  aliases: string[];
}

/** Shapes on a 24-unit grid. */
const arrow = polygon([
  [4, 2],
  [4, 19.5],
  [8.6, 15.4],
  [11.6, 22],
  [14.6, 20.6],
  [11.7, 14.3],
  [17.8, 13.9],
]);
const doubleArrow = (angle: number): Shape => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const base = union(
    line(6, 12, 18, 12, 2.4),
    polygon([
      [2, 12],
      [7.5, 7],
      [7.5, 17],
    ]),
    polygon([
      [22, 12],
      [16.5, 7],
      [16.5, 17],
    ]),
  );
  return (x, y) => base((x - 12) * c + (y - 12) * s + 12, -(x - 12) * s + (y - 12) * c + 12);
};
const hand = union(
  line(10, 4, 10, 14, 3.4),
  line(13.4, 9.5, 13.4, 14, 3.2),
  line(16.6, 10.4, 16.6, 14, 3),
  line(6, 12.5, 9, 16, 3),
  polygon([
    [8.4, 12],
    [18, 12],
    [18, 17],
    [16, 21],
    [10.4, 21],
    [7.4, 16],
  ]),
);
const fist = union(
  line(8, 11, 8, 14, 3.2),
  line(11, 10, 11, 14, 3.2),
  line(14, 10, 14, 14, 3.2),
  line(17, 11, 17, 14, 3),
  polygon([
    [6.6, 12.5],
    [18.5, 12.5],
    [18.4, 17],
    [16, 21],
    [10, 21],
    [7, 17],
  ]),
);

const CURSORS: CursorSpec[] = [
  {
    hotspot: [4, 2],
    shape: arrow,
    aliases: ['default', 'left_ptr', 'arrow', 'top_left_arrow', 'context-menu'],
  },
  { hotspot: [10, 3], shape: hand, aliases: ['pointer', 'hand2', 'hand1', 'pointing_hand'] },
  {
    hotspot: [12, 12],
    shape: union(line(12, 5, 12, 19, 2), line(9, 4, 15, 4, 2), line(9, 20, 15, 20, 2)),
    aliases: ['text', 'xterm', 'ibeam', 'vertical-text'],
  },
  {
    hotspot: [12, 12],
    shape: union(line(12, 3, 12, 21, 2), line(3, 12, 21, 12, 2)),
    aliases: ['crosshair', 'cross', 'tcross', 'cell'],
  },
  { hotspot: [12, 12], shape: ring(12, 12, 7, 3.2), aliases: ['wait', 'watch'] },
  {
    hotspot: [4, 2],
    shape: union(arrow, ring(18, 19, 3.2, 1.8)),
    aliases: ['progress', 'left_ptr_watch', 'half-busy'],
  },
  {
    hotspot: [12, 12],
    shape: union(ring(12, 12, 7.5, 2.8), line(7, 7, 17, 17, 2.8)),
    aliases: ['not-allowed', 'no-drop', 'crossed_circle', 'forbidden'],
  },
  { hotspot: [12, 12], shape: hand, aliases: ['grab', 'openhand'] },
  { hotspot: [12, 12], shape: fist, aliases: ['grabbing', 'closedhand', 'dnd-move'] },
  {
    hotspot: [12, 12],
    shape: union(doubleArrow(0), doubleArrow(Math.PI / 2)),
    aliases: ['move', 'fleur', 'all-scroll', 'size_all'],
  },
  {
    hotspot: [12, 12],
    shape: doubleArrow(0),
    aliases: [
      'ew-resize',
      'col-resize',
      'e-resize',
      'w-resize',
      'sb_h_double_arrow',
      'left_side',
      'right_side',
      'size_hor',
      'split_h',
    ],
  },
  {
    hotspot: [12, 12],
    shape: doubleArrow(Math.PI / 2),
    aliases: [
      'ns-resize',
      'row-resize',
      'n-resize',
      's-resize',
      'sb_v_double_arrow',
      'top_side',
      'bottom_side',
      'size_ver',
      'split_v',
    ],
  },
  {
    hotspot: [12, 12],
    shape: doubleArrow(Math.PI / 4),
    aliases: [
      'nwse-resize',
      'nw-resize',
      'se-resize',
      'top_left_corner',
      'bottom_right_corner',
      'size_fdiag',
    ],
  },
  {
    hotspot: [12, 12],
    shape: doubleArrow(-Math.PI / 4),
    aliases: [
      'nesw-resize',
      'ne-resize',
      'sw-resize',
      'top_right_corner',
      'bottom_left_corner',
      'size_bdiag',
    ],
  },
  {
    hotspot: [12, 12],
    shape: union(circle(12, 18.5, 1.8), line(12, 12, 12, 14.5, 2.6), ring(12, 8.5, 4, 2.6)),
    aliases: ['help', 'question_arrow', 'whats_this'],
  },
];

export const CURSOR_NAMES = CURSORS.flatMap(({ aliases }) => aliases);

export function cursorColours(palette: Palette): { body: string; outline: string } {
  const outline =
    contrast(palette.accent, '#ffffff') > contrast(palette.accent, '#101414') ? '#ffffff' : '#101414';
  return { body: palette.accent, outline };
}

export function renderCursor(name: string, size: number, palette: Palette): Image {
  const { shape } = CURSORS.find(({ aliases }) => aliases.includes(name)) ?? CURSORS[0]!;
  const { body, outline } = cursorColours(palette);
  const scale = size / 24;
  const scaled: Shape = (x, y) => shape(x / scale, y / scale) * scale;
  const image = createImage(size, size);
  paint(image, grow(scaled, 1.4 * scale), parseHex(outline));
  return paint(image, scaled, parseHex(body));
}

/** Xcursor file format: a header, a table of contents and premultiplied ARGB images. */
function encodeXcursor(
  images: Array<{ image: Image; hotspot: [number, number]; nominal: number }>,
): Uint8Array {
  const words = (...values: number[]) => {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setUint32(index * 4, value, true));
    return bytes;
  };
  const IMAGE = 0xfffd0002;
  let position = 16 + images.length * 12;
  const toc: Uint8Array[] = [];
  const bodies = images.map(({ image: { width, height, data }, hotspot, nominal }) => {
    toc.push(words(IMAGE, nominal, position));
    const pixels = new Uint8Array(width * height * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      const alpha = data[i + 3]! / 255;
      pixels.set(
        [data[i + 2]! * alpha, data[i + 1]! * alpha, data[i]! * alpha, data[i + 3]!].map(Math.round),
        i,
      );
    }
    position += 36 + pixels.length;
    return concat([words(36, IMAGE, nominal, 1, width, height, ...hotspot, 50), pixels]);
  });
  return concat([words(0x72756358, 16, 0x10000, images.length), ...toc, ...bodies]);
}

const SIZES = [24, 32, 48, 64];

export function cursorFiles(palette: Palette): Array<{ name: string; content: Uint8Array }> {
  return CURSORS.flatMap(({ hotspot, aliases }) => {
    const content = encodeXcursor(
      SIZES.map((size) => ({
        image: renderCursor(aliases[0]!, size, palette),
        nominal: size,
        hotspot: hotspot.map((value) => Math.round((value * size) / 24)) as [number, number],
      })),
    );
    return aliases.map((name) => ({ name, content }));
  });
}
