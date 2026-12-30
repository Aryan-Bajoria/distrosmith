import type { DistroConfig, Palette } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { ansi, fontFamily, rgba } from '@distrosmith/theme';
import type { CSSProperties } from 'react';

export const SCREEN = { width: 1280, height: 800 };

const FONT_STACKS: Record<string, string> = {
  inter: 'Inter Variable',
  noto: 'Noto Sans Variable',
  cantarell: 'Cantarell',
  roboto: 'Roboto Variable',
  'open-sans': 'Open Sans Variable',
  'jetbrains-mono': 'JetBrains Mono Variable',
  'fira-code': 'Fira Code Variable',
  hack: 'Hack',
};
export const fontStack = (id: string, fallback: 'sans-serif' | 'monospace'): string =>
  `"${FONT_STACKS[id] ?? fontFamily(id)}", ${fallback}`;

const DURATIONS = { none: 0, quick: 120, smooth: 260, springy: 420 };
const PADDING = { compact: 6, normal: 10, roomy: 15 };

export interface Scene {
  config: DistroConfig;
  context: Context;
  palette: Palette;
  dark: boolean;
  colours: string[];
  style: CSSProperties;
}

export function createScene(context: Context, dark: boolean): Scene {
  const { config } = context;
  const { look, shell } = config;
  const p = look.palette[dark ? 'dark' : 'light'];
  return {
    config,
    context,
    palette: p,
    dark,
    colours: ansi(p),
    style: {
      '--p-bg': p.background,
      '--p-surface': p.surface,
      '--p-raised': p.raised,
      '--p-text': p.text,
      '--p-muted': p.muted,
      '--p-border': p.border,
      '--p-accent': p.accent,
      '--p-accent-text': p.accentText,
      '--p-secondary': p.secondary,
      '--p-red': p.red,
      '--p-green': p.green,
      '--p-window': rgba(p.background, look.windowOpacity),
      '--p-panel': rgba(p.background, look.panelOpacity),
      '--p-radius': `${look.radius}px`,
      '--p-border-width': `${look.borderWidth}px`,
      '--p-gap': `${look.gaps}px`,
      '--p-shadow': look.shadow
        ? `0 ${Math.round(look.shadow / 3)}px ${look.shadow}px ${rgba('#000000', dark ? 0.45 : 0.24)}`
        : 'none',
      '--p-blur': look.blur ? `blur(${look.blur}px)` : 'none',
      '--p-motion': `${DURATIONS[look.animation]}ms`,
      '--p-ease': look.animation === 'springy' ? 'cubic-bezier(.3,1.5,.5,1)' : 'cubic-bezier(.2,.8,.2,1)',
      '--p-pad': `${PADDING[look.density]}px`,
      '--p-ui': fontStack(look.fonts.ui, 'sans-serif'),
      '--p-mono': fontStack(look.fonts.mono, 'monospace'),
      '--p-size': `${look.fonts.size * 1.333}px`,
      '--p-bar': `${shell.barHeight}px`,
      '--p-dock': `${shell.dockSize}px`,
      '--p-folder': look.folderColor === 'accent' ? p.accent : p.blue,
    },
  };
}
