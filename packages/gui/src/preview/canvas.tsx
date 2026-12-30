import type { Look, Palette } from '@distrosmith/core';
import {
  createImage,
  markShape,
  paint,
  parseHex,
  renderCursor,
  renderWallpaper,
  type Image,
} from '@distrosmith/theme';
import { memo, useEffect, useRef, type CSSProperties } from 'react';

interface PictureProps {
  draw: () => Image;
  watch: unknown[];
  className?: string;
  style?: CSSProperties;
}

const show = (canvas: HTMLCanvasElement, { width, height, data }: Image) => {
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
};

/**
 * Shows an image drawn by the same code that writes it into the finished system. Drawing waits until
 * the picture is on the screen and the change that asked for it has been shown.
 */
function Picture({ draw, watch, className, style }: PictureProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      timer = setTimeout(() => show(target, draw()));
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
    // The caller lists what the picture depends on.
  }, watch);
  return <canvas ref={canvas} aria-hidden className={className} style={style} />;
}

interface WallpaperProps {
  wallpaper: Look['wallpaper'];
  palette: Palette;
  dark: boolean;
  blur?: number;
  width?: number;
}
export const Wallpaper = memo(({ wallpaper, palette, dark, blur = 0, width = 640 }: WallpaperProps) => {
  const style = blur ? { filter: `blur(${blur}px)`, transform: 'scale(1.06)' } : undefined;
  const source = wallpaper.kind === 'file' ? wallpaper.data : wallpaper.kind === 'url' ? wallpaper.url : '';
  if (source) return <img className="wallpaper" src={source} alt="" style={style} />;
  return (
    <Picture
      className="wallpaper"
      style={style}
      draw={() => renderWallpaper(wallpaper, palette, width, Math.round(width * 0.625), dark)}
      watch={[wallpaper.pattern, wallpaper.seed, palette, dark, width]}
    />
  );
});

export const Mark = ({ id, size, colour }: { id: string; size: number; colour: string }) => (
  <Picture
    draw={() => {
      const shape = markShape(id, size * 2);
      const image = createImage(size * 2, size * 2);
      return shape ? paint(image, shape, parseHex(colour)) : image;
    }}
    watch={[id, size, colour]}
    style={{ width: size, height: size }}
  />
);

export const Pointer = ({
  name = 'default',
  size,
  palette,
  className,
}: {
  name?: string;
  size: number;
  palette: Palette;
  className?: string;
}) => (
  <Picture
    className={className}
    draw={() => renderCursor(name, size * 2, palette)}
    watch={[name, size, palette]}
    style={{ width: size, height: size }}
  />
);
