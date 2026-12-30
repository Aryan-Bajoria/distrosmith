export const PALETTE_KEYS = [
  'background',
  'surface',
  'raised',
  'text',
  'muted',
  'border',
  'accent',
  'accentText',
  'secondary',
  'red',
  'green',
  'yellow',
  'blue',
  'magenta',
  'cyan',
] as const;

export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type Palette = Record<PaletteKey, string>;
export interface PalettePair {
  name: string;
  dark: Palette;
  light: Palette;
}

export const DEFAULT_PALETTE: PalettePair = {
  name: 'Tidewater',
  dark: {
    background: '#10191c',
    surface: '#172327',
    raised: '#213136',
    text: '#e4eded',
    muted: '#93a7aa',
    border: '#2d4147',
    accent: '#5cc2b4',
    accentText: '#07211d',
    secondary: '#e58f78',
    red: '#e8736c',
    green: '#7fc48a',
    yellow: '#dcc27a',
    blue: '#6fa9dc',
    magenta: '#c08fc9',
    cyan: '#5fc0c9',
  },
  light: {
    background: '#f3f6f5',
    surface: '#ffffff',
    raised: '#e6eceb',
    text: '#17262a',
    muted: '#566a6e',
    border: '#cbd6d5',
    accent: '#11796d',
    accentText: '#ffffff',
    secondary: '#b4502f',
    red: '#b93a35',
    green: '#2f7d42',
    yellow: '#8a6a10',
    blue: '#23659f',
    magenta: '#84498f',
    cyan: '#12717c',
  },
};
