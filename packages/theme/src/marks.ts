import { circle, grow, intersect, line, polygon, ring, union, type Shape } from './raster.ts';

/** Geometric marks for splash and login screens, drawn inside a square of `size`. */
export function markShape(id: string, size: number): Shape | undefined {
  const at = (value: number) => value * size;
  switch (id) {
    case 'ring':
      return union(ring(at(0.5), at(0.5), at(0.34), at(0.1)), circle(at(0.5), at(0.5), at(0.09)));
    case 'layers':
      return union(
        ...[0.3, 0.5, 0.7].map((y, i) => {
          const w = 0.2 + i * 0.09;
          return line(at(0.5 - w), at(y), at(0.5 + w), at(y), at(0.11));
        }),
      );
    case 'wave':
      return intersect(circle(at(0.5), at(0.5), at(0.42)), (x, y) => {
        const crest = (offset: number) =>
          Math.abs(y - at(offset) - Math.sin((x / size) * Math.PI * 3) * at(0.06)) - at(0.05);
        return Math.min(crest(0.32), crest(0.5), crest(0.68));
      });
    case 'hexagon': {
      const points = Array.from({ length: 6 }, (_, i): [number, number] => {
        const angle = (Math.PI / 3) * i + Math.PI / 6;
        return [at(0.5 + Math.cos(angle) * 0.36), at(0.5 + Math.sin(angle) * 0.36)];
      });
      const outline = polygon(points);
      return union((x, y) => Math.abs(outline(x, y)) - at(0.045), grow(circle(at(0.5), at(0.5), at(0.1)), 0));
    }
    default:
      return undefined;
  }
}
