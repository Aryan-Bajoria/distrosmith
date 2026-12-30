import {
  PALETTE_KEYS,
  type ImportedTheme,
  type Palette,
  type PaletteKey,
  type PalettePair,
} from '@distrosmith/core';
import { contrast, ensureContrast, luminance, mix, toHex, toOklch, type Rgb } from './color.ts';

export type ThemeKind = ImportedTheme['kind'];
export interface DetectedTheme {
  kind: ThemeKind;
  name: string;
  root: string;
}

const SIGNATURES: Array<[ThemeKind, RegExp]> = [
  ['gtk', /^(.*?)([^/]+)\/gtk-(?:3|4)\.0\/gtk\.css$/],
  ['cursors', /^(.*?)([^/]+)\/cursors\/(?:left_ptr|default)$/],
  ['icons', /^(.*?)([^/]+)\/(?:scalable|symbolic|\d+x\d+|places|apps)\/.+\.(?:svg|png)$/],
  ['kvantum', /^(.*?)([^/]+)\/[^/]+\.kvconfig$/],
  ['color-scheme', /^(.*?)([^/]+)\.colors$/],
  ['plasma', /^(.*?)([^/]+)\/metadata\.(?:json|desktop)$/],
  ['aurorae', /^(.*?)([^/]+)\/decoration\.svg$/],
  ['grub', /^(.*?)([^/]+)\/theme\.txt$/],
  ['plymouth', /^(.*?)([^/]+)\/[^/]+\.plymouth$/],
  ['sddm', /^(.*?)([^/]+)\/Main\.qml$/],
  ['sounds', /^(.*?)([^/]+)\/stereo\/[^/]+\.(?:oga|ogg|wav)$/],
  ['wallpaper', /^(.*?)([^/]+)\.(?:jpe?g|png|webp)$/],
];

/** Recognises themes from the paths in an archive. Wallpapers only count when nothing else matches. */
export function detectThemes(paths: string[]): DetectedTheme[] {
  const found = new Map<string, DetectedTheme>();
  for (const path of paths) {
    for (const [kind, pattern] of SIGNATURES) {
      const match = path.match(pattern);
      if (!match) continue;
      const root = kind === 'color-scheme' || kind === 'wallpaper' ? path : `${match[1]}${match[2]}`;
      if (kind === 'icons' && !paths.includes(`${root}/index.theme`)) continue;
      found.set(`${kind}:${root}`, { kind, name: match[2]!, root });
      break;
    }
  }
  const themes = [...found.values()];
  const cursorRoots = new Set(themes.filter(({ kind }) => kind === 'cursors').map(({ root }) => root));
  const structured = themes.filter(
    ({ kind, root }) =>
      kind !== 'wallpaper' &&
      !(kind === 'icons' && cursorRoots.has(root)) &&
      !(
        kind === 'plasma' &&
        themes.some((other) => other !== undefined && other.root === root && other.kind !== 'plasma')
      ),
  );
  return structured.length ? structured : themes;
}

/** Where each kind belongs on the installed system. */
export const INSTALL_PATHS: Record<Exclude<ThemeKind, 'palette'>, string> = {
  gtk: '/usr/share/themes',
  icons: '/usr/share/icons',
  cursors: '/usr/share/icons',
  kvantum: '/usr/share/Kvantum',
  'color-scheme': '/usr/share/color-schemes',
  plasma: '/usr/share/plasma/desktoptheme',
  aurorae: '/usr/share/aurorae/themes',
  wallpaper: '/usr/share/backgrounds',
  sounds: '/usr/share/sounds',
  grub: '/usr/share/grub/themes',
  plymouth: '/usr/share/plymouth/themes',
  sddm: '/usr/share/sddm/themes',
  'gnome-extension': '/usr/share/gnome-shell/extensions',
};

const HEX = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/i;
function parseColour(value: string): string | undefined {
  const hex = value.match(HEX)?.[0];
  if (hex)
    return hex.length === 4
      ? `#${[...hex.slice(1)].map((digit) => digit + digit).join('')}`.toLowerCase()
      : hex.slice(0, 7).toLowerCase();
  const rgb = value.match(/(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/);
  if (rgb) return toHex(rgb.slice(1, 4).map(Number) as Rgb);
  return /^\s*"?([0-9a-f]{6})"?\s*$/i.test(value)
    ? `#${value.replace(/["\s]/g, '').toLowerCase()}`
    : undefined;
}

/** Names used by GTK, KDE, Kvantum, terminals and base16, in order of preference. */
const ALIASES: Record<PaletteKey, string[]> = {
  background: [
    'window_bg_color',
    'theme_bg_color',
    'colors:window/backgroundnormal',
    'window.color',
    'base00',
    'background',
    'base',
  ],
  surface: [
    'view_bg_color',
    'theme_base_color',
    'colors:view/backgroundnormal',
    'base.color',
    'base01',
    'mantle',
    'color0',
  ],
  raised: [
    'card_bg_color',
    'popover_bg_color',
    'colors:button/backgroundnormal',
    'button.color',
    'base02',
    'surface0',
    'color8',
  ],
  text: [
    'window_fg_color',
    'theme_fg_color',
    'theme_text_color',
    'colors:window/foregroundnormal',
    'text.color',
    'base05',
    'foreground',
    'text',
  ],
  muted: [
    'insensitive_fg_color',
    'colors:window/foregroundinactive',
    'disabled.text.color',
    'base04',
    'subtext0',
    'color7',
  ],
  border: ['borders', 'mid.color', 'base03', 'surface1'],
  accent: [
    'accent_bg_color',
    'accent_color',
    'theme_selected_bg_color',
    'colors:selection/backgroundnormal',
    'highlight.color',
    'base0d',
    'accent',
    'color4',
  ],
  accentText: [
    'accent_fg_color',
    'theme_selected_fg_color',
    'colors:selection/foregroundnormal',
    'highlight.text.color',
  ],
  secondary: ['base09', 'peach', 'link.visited.color', 'color5'],
  red: ['error_color', 'colors:view/foregroundnegative', 'base08', 'red', 'color1'],
  green: ['success_color', 'colors:view/foregroundpositive', 'base0b', 'green', 'color2'],
  yellow: ['warning_color', 'colors:view/foregroundneutral', 'base0a', 'yellow', 'color3'],
  blue: ['colors:view/foregroundlink', 'link.color', 'blue', 'color4', 'base0d'],
  magenta: ['colors:view/foregroundvisited', 'magenta', 'mauve', 'color5', 'base0e'],
  cyan: ['cyan', 'teal', 'color6', 'base0c'],
};

/** Reads colour assignments from CSS, INI, terminal, YAML or JSON theme files. */
export function readColours(text: string): Map<string, string> {
  const colours = new Map<string, string>();
  const references = new Map<string, string>();
  let section = '';
  for (const raw of text.split(/[\n;](?!\d)/)) {
    const line = raw.trim();
    const heading = line.match(/^\[(.+)\]$/);
    if (heading) {
      section = heading[1]!.toLowerCase();
      continue;
    }
    const match = line.match(/^(?:@define-color\s+|--|\$|")?([\w.-]+)"?\s*(?:[:=]|\s)\s*(.+?),?$/);
    if (!match) continue;
    const name = match[1]!.toLowerCase();
    const colour = parseColour(match[2]!);
    if (colour) {
      for (const key of section.startsWith('colors:') ? [`${section}/${name}`] : [name])
        if (!colours.has(key)) colours.set(key, colour);
    } else if (match[2]!.startsWith('@'))
      references.set(name, match[2]!.slice(1).replace(/\W.*$/, '').toLowerCase());
  }
  for (const [name, target] of references) if (colours.has(target)) colours.set(name, colours.get(target)!);
  return colours;
}

const other = (dark: boolean) => (dark ? 'light' : 'dark');

/** Builds a palette from whatever a theme defines, filling gaps so that text stays readable. */
export function extractPalette(
  name: string,
  texts: string[],
  fallback: PalettePair,
): PalettePair | undefined {
  const colours = new Map(texts.flatMap((text) => [...readColours(text)]).reverse());
  const read = (key: PaletteKey) => ALIASES[key].map((alias) => colours.get(alias)).find(Boolean);
  const background = read('background');
  const text = read('text');
  if (!background || !text) return undefined;
  const dark = luminance(background) < luminance(text);
  const accent =
    read('accent') ??
    [...colours.values()].sort((a, b) => toOklch(b).c - toOklch(a).c)[0] ??
    fallback.dark.accent;
  const base = fallback[dark ? 'dark' : 'light'];
  const derived: Partial<Palette> = {
    background,
    text: ensureContrast(text, background, 4.5),
    accent,
    surface: mix(background, text, 0.05),
    raised: mix(background, text, 0.11),
    border: mix(background, text, 0.2),
    muted: mix(text, background, 0.3),
    accentText: contrast(accent, background) > contrast(accent, text) ? background : text,
    secondary: read('magenta') ?? base.secondary,
  };
  const palette = Object.fromEntries(
    PALETTE_KEYS.map((key) => [key, read(key) ?? derived[key] ?? base[key]]),
  ) as Palette;
  palette.text = ensureContrast(palette.text, palette.raised, 4.5);
  palette.muted = ensureContrast(palette.muted, palette.surface, 4.5);
  palette.accentText = ensureContrast(palette.accentText, palette.accent, 4.5);
  return { name, dark: palette, light: palette, [other(dark)]: fallback[other(dark)] };
}

/** Other settings worth carrying over from an imported theme. */
export function extractDetails(text: string): { radius?: number; font?: string } {
  const radius = text.match(/(?:window[^{]*|decoration[^{]*)\{[^}]*border-radius:\s*(\d+)px/)?.[1];
  const font = text.match(
    /(?:gtk-font-name\s*=\s*"?|font-family:\s*"?)([A-Za-z][\w ]+?)(?:\s+\d+)?"?\s*(?:[;,\n]|$)/,
  )?.[1];
  return { ...(radius ? { radius: Number(radius) } : {}), ...(font ? { font } : {}) };
}
