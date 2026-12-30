import { zlibSync } from 'fflate';
import type { Rgb } from './color.ts';

export interface Image {
  width: number;
  height: number;
  data: Uint8Array;
}
/** Distance to a shape's edge in pixels, negative inside. */
export type Shape = (x: number, y: number) => number;

export const createImage = (width: number, height: number): Image => ({
  width,
  height,
  data: new Uint8Array(width * height * 4),
});

export function fill(image: Image, colour: Rgb, alpha = 1): Image {
  for (let i = 0; i < image.data.length; i += 4) image.data.set([...colour, alpha * 255], i);
  return image;
}

/** Paints a shape with a soft edge over what is already there. */
export function paint(image: Image, shape: Shape, colour: Rgb, alpha = 1, softness = 1): Image {
  const { width, height, data } = image;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const source = Math.min(1, Math.max(0, 0.5 - shape(x + 0.5, y + 0.5) / softness)) * alpha;
      if (source <= 0) continue;
      const i = (y * width + x) * 4;
      const under = data[i + 3]! / 255;
      const total = source + under * (1 - source);
      for (let channel = 0; channel < 3; channel++) {
        data[i + channel] = Math.round(
          (colour[channel]! * source + data[i + channel]! * under * (1 - source)) / total,
        );
      }
      data[i + 3] = Math.round(total * 255);
    }
  }
  return image;
}

export const circle =
  (cx: number, cy: number, radius: number): Shape =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - radius;
export const ring =
  (cx: number, cy: number, radius: number, width: number): Shape =>
  (x, y) =>
    Math.abs(Math.hypot(x - cx, y - cy) - radius) - width / 2;
export const roundedRect =
  (left: number, top: number, width: number, height: number, radius: number): Shape =>
  (x, y) => {
    const r = Math.min(radius, width / 2, height / 2);
    const dx = Math.abs(x - left - width / 2) - width / 2 + r;
    const dy = Math.abs(y - top - height / 2) - height / 2 + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  };
export const line =
  (x1: number, y1: number, x2: number, y2: number, width: number): Shape =>
  (x, y) => {
    const [dx, dy] = [x2 - x1, y2 - y1];
    const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - x1 - t * dx, y - y1 - t * dy) - width / 2;
  };
export const polygon =
  (points: Array<[number, number]>): Shape =>
  (x, y) => {
    let distance = Infinity;
    let inside = false;
    points.forEach(([x1, y1], index) => {
      const [x2, y2] = points[(index + 1) % points.length]!;
      distance = Math.min(distance, line(x1, y1, x2, y2, 0)(x, y));
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
    });
    return inside ? -distance : distance;
  };
export const union =
  (...shapes: Shape[]): Shape =>
  (x, y) =>
    Math.min(...shapes.map((shape) => shape(x, y)));
export const intersect =
  (...shapes: Shape[]): Shape =>
  (x, y) =>
    Math.max(...shapes.map((shape) => shape(x, y)));
export const grow =
  (shape: Shape, by: number): Shape =>
  (x, y) =>
    shape(x, y) - by;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number =>
  (bytes.reduce((crc, value) => CRC_TABLE[(crc ^ value) & 255]! ^ (crc >>> 8), 0xffffffff) ^ 0xffffffff) >>>
  0;

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(body.length + 12);
  const view = new DataView(out.buffer);
  view.setUint32(0, body.length);
  out.set(
    [...type].map((letter) => letter.charCodeAt(0)),
    4,
  );
  out.set(body, 8);
  view.setUint32(body.length + 8, crc32(out.subarray(4, body.length + 8)));
  return out;
}

export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function encodePng({ width, height, data }: Image): Uint8Array {
  const opaque = !data.some((value, index) => index % 4 === 3 && value !== 255);
  const channels = opaque ? 3 : 4;
  const stride = width * channels;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 1; // "Sub" filter: smooth gradients compress several times better.
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) {
        const at = (y * width + x) * 4 + c;
        raw[row + 1 + x * channels + c] = data[at]! - (x ? data[at - 4]! : 0);
      }
    }
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, opaque ? 2 : 6], 8);
  return concat([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(raw, { level: 6 })),
    chunk('IEND', new Uint8Array()),
  ]);
}
