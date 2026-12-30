import { findComponent } from '@distrosmith/catalog';
import { slug, type ImportedTheme, type Look, type OsFile, type Palette } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { bare } from './color.ts';

/** One look in one scheme. Everything a theme target needs to write its files. */
export interface Variant {
  context: Context;
  look: Look;
  dark: boolean;
  palette: Palette;
  /** Directory name for generated themes, unique per profile and scheme. */
  id: string;
  title: string;
  fonts: { ui: string; mono: string; size: number };
  wallpaper: string;
}

export interface TargetOutput {
  /** Installed system-wide. */
  files?: OsFile[];
  /** Relative to a home directory. */
  home?: OsFile[];
  /** dconf keys, as `path/key` with a GVariant value. */
  dconf?: Record<string, string>;
}
export type Target = (variant: Variant) => TargetOutput;

const FONT_FAMILIES: Record<string, string> = {
  inter: 'Inter',
  noto: 'Noto Sans',
  cantarell: 'Cantarell',
  roboto: 'Roboto',
  'open-sans': 'Open Sans',
  'jetbrains-mono': 'JetBrains Mono',
  'fira-code': 'Fira Code',
  hack: 'Hack',
};
export const fontFamily = (id: string): string => FONT_FAMILIES[id] ?? findComponent(id, 'font')?.name ?? id;

export function createVariant(context: Context, look: Look, profile: string, dark: boolean): Variant {
  const id = [context.config.identity.id, profile === 'default' ? '' : slug(profile), dark ? 'dark' : 'light']
    .filter(Boolean)
    .join('-');
  return {
    context,
    look,
    dark,
    id,
    palette: dark ? look.palette.dark : look.palette.light,
    title: `${context.config.identity.name}${profile === 'default' ? '' : ` ${profile}`} ${dark ? 'Dark' : 'Light'}`,
    fonts: { ui: fontFamily(look.fonts.ui), mono: fontFamily(look.fonts.mono), size: look.fonts.size },
    wallpaper: `/usr/share/backgrounds/${id}.${wallpaperExtension(look)}`,
  };
}

export const wallpaperExtension = ({ wallpaper }: Look): string =>
  wallpaper.kind === 'file'
    ? (wallpaper.data.match(/^data:image\/(\w+)/)?.[1]?.replace('jpeg', 'jpg') ?? 'png')
    : 'png';

const PACKAGED_ICONS: Record<string, [dark: string, light: string]> = {
  papirus: ['Papirus-Dark', 'Papirus-Light'],
  adwaita: ['Adwaita', 'Adwaita'],
  breeze: ['breeze-dark', 'breeze'],
  yaru: ['Yaru-dark', 'Yaru'],
  'numix-circle': ['Numix-Circle', 'Numix-Circle-Light'],
  tela: ['Tela-dark', 'Tela-light'],
};
const PACKAGED_CURSORS: Record<string, [dark: string, light: string]> = {
  bibata: ['Bibata-Modern-Ice', 'Bibata-Modern-Classic'],
  'adwaita-cursors': ['Adwaita', 'Adwaita'],
  'breeze-cursors': ['breeze_cursors', 'breeze_cursors'],
  phinger: ['phinger-cursors-light', 'phinger-cursors-dark'],
};

/** Directory of the imported theme that replaces the generated one, if there is one. */
export const adoptedTheme = (look: Look, kind: ImportedTheme['kind']): string | undefined =>
  look.imported.find((theme) => theme.kind === kind && theme.id === look.adopted[kind])?.directory;
export const systemThemeName = (look: Look, kind: 'grub' | 'plymouth' | 'sddm'): string =>
  adoptedTheme(look, kind) ?? 'distrosmith';

const imported = (look: Look, value: string): string | undefined =>
  look.imported.find(({ id }) => id === value)?.directory;
const pick = (table: Record<string, [string, string]>, key: string, dark: boolean) =>
  table[key]?.[dark ? 0 : 1];

export const baseIconTheme = ({ look, dark }: Variant): string =>
  imported(look, look.iconTheme) ?? pick(PACKAGED_ICONS, look.iconTheme, dark) ?? 'Adwaita';
export const iconThemeName = (variant: Variant): string =>
  variant.look.folderColor === 'accent' ? variant.id : baseIconTheme(variant);
export const cursorThemeName = ({ look, dark, id }: Variant): string =>
  imported(look, look.cursorTheme) ??
  (look.cursorTheme === 'generated'
    ? `${id}-cursors`
    : (pick(PACKAGED_CURSORS, look.cursorTheme, dark) ?? 'Adwaita'));
export const gtkThemeName = ({ look, dark, id }: Variant): string =>
  imported(look, look.gtkTheme) ?? (look.gtkTheme === 'generated' ? id : dark ? 'Adwaita-dark' : 'Adwaita');
export const soundThemeName = ({ look, context }: Variant): string =>
  imported(look, look.soundTheme) ??
  (look.soundTheme.startsWith('generated') ? context.config.identity.id : 'freedesktop');
export const COMMANDS: Record<string, string> = {
  'gnome-console': 'kgx',
  'xfce4-terminal': 'xfce4-terminal',
  'cosmic-term': 'cosmic-term',
  helix: 'hx',
  neovim: 'nvim',
  chromium: 'chromium',
  brave: 'flatpak run com.brave.Browser',
  gnome: 'nautilus',
};
export const terminalCommand = ({ context }: Variant): string => {
  const id = context.slots.terminal === 'builtin' ? 'xterm' : context.slots.terminal;
  return COMMANDS[id] ?? id;
};
/** i3lock is white unless told otherwise. */
export const i3lockCommand = ({ palette }: Variant): string => `i3lock --color=${bare(palette.background)}`;
/** A font as Qt 5 and Qt 6 both read it: 50 is their older number for the regular weight. */
export const qtFont = (family: string, size: number): string => `${family},${size},-1,5,50,0,0,0,0,0`;
export const quoted = (value: string): string => `'${value.replaceAll("'", "\\'")}'`;
export const panelPadding = { compact: 4, normal: 7, roomy: 10 } as const;

/** The Ubuntu release whose packages a system uses, which on Linux Mint is an older one. */
export const ubuntuVersion = ({ distro, release }: Context): string | undefined =>
  distro.id === 'ubuntu' || distro.id === 'mint' ? (release.parentVersion ?? release.version) : undefined;
