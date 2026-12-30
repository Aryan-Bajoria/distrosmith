import { compareVersions, file, ini, type Palette } from '@distrosmith/core';
import type { Context } from '@distrosmith/engine';
import { bare, mix, rgbList } from '../color.ts';
import { qtFont, quoted, ubuntuVersion, type Target } from '../variant.ts';
import { channel } from '../xfconf.ts';

/** The sixteen ANSI colours, normal then bright. */
export function ansi(p: Palette): string[] {
  const colours = [p.raised, p.red, p.green, p.yellow, p.blue, p.magenta, p.cyan, p.muted];
  return [...colours, p.border, ...colours.slice(1, 7).map((colour) => mix(colour, p.text, 0.22)), p.text];
}
const NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

/** Foot refuses names from other versions: the cursor moved in 1.25 and the colours were renamed in 1.27. */
function footNames(context: Context): {
  colours: string;
  cursor: [section: string, key: string];
} {
  const ubuntu = ubuntuVersion(context);
  if (!ubuntu || compareVersions(ubuntu, '26.10') >= 0)
    return { colours: 'colors-dark', cursor: ['colors-dark', 'cursor'] };
  return {
    colours: 'colors',
    cursor: compareVersions(ubuntu, '26.04') >= 0 ? ['colors', 'cursor'] : ['cursor', 'color'],
  };
}

export const terminals: Target = ({ palette: p, fonts: { mono, size }, look, title, context }) => {
  const colours = ansi(p);
  const opacity = look.windowOpacity;
  const padding = { compact: 6, normal: 12, roomy: 20 }[look.density];
  const named = (offset: number) =>
    Object.fromEntries(NAMES.map((name, i) => [name, `"${colours[i + offset]}"`]));
  const used = (id: string) => context.slots.terminal === id;
  const rgbTriple = (colour: string) => ({ Color: rgbList(colour) });
  const konsoleScheme = () =>
    ini({
      Background: rgbTriple(p.background),
      Foreground: rgbTriple(p.text),
      ...Object.fromEntries(
        colours.map((colour, i) => [`Color${i % 8}${i > 7 ? 'Intense' : ''}`, rgbTriple(colour)]),
      ),
      General: { Description: title, Opacity: opacity, Blur: look.blur > 0 },
    });
  const footConfig = () => {
    const {
      colours: section,
      cursor: [cursorSection, cursorKey],
    } = footNames(context);
    const cursor = { [cursorKey]: `${bare(p.accentText)} ${bare(p.accent)}` };
    const shades = {
      alpha: opacity,
      background: bare(p.background),
      foreground: bare(p.text),
      'selection-background': bare(p.accent),
      'selection-foreground': bare(p.accentText),
      ...Object.fromEntries(
        colours.map((colour, i) => [i < 8 ? `regular${i}` : `bright${i - 8}`, bare(colour)]),
      ),
    };
    return ini({
      main: { font: `${mono}:size=${size}`, pad: `${padding}x${padding}` },
      [cursorSection]: cursor,
      [section]: { ...shades, ...(section === cursorSection ? cursor : {}) },
    });
  };
  const home = [
    used('kitty') &&
      file(
        '.config/kitty/kitty.conf',
        [
          `font_family ${mono}`,
          `font_size ${size}`,
          `background_opacity ${opacity}`,
          `window_padding_width ${padding}`,
          `background ${p.background}`,
          `foreground ${p.text}`,
          `cursor ${p.accent}`,
          `selection_background ${p.accent}`,
          `selection_foreground ${p.accentText}`,
          `active_tab_background ${p.accent}`,
          `active_tab_foreground ${p.accentText}`,
          'confirm_os_window_close 0',
          ...colours.map((colour, i) => `color${i} ${colour}`),
          '',
        ].join('\n'),
      ),
    used('ghostty') &&
      file(
        '.config/ghostty/config',
        [
          `font-family = ${mono}`,
          `font-size = ${size}`,
          `background-opacity = ${opacity}`,
          `window-padding-x = ${padding}`,
          `window-padding-y = ${padding}`,
          `background = ${bare(p.background)}`,
          `foreground = ${bare(p.text)}`,
          `cursor-color = ${bare(p.accent)}`,
          `selection-background = ${bare(p.accent)}`,
          `selection-foreground = ${bare(p.accentText)}`,
          ...colours.map((colour, i) => `palette = ${i}=${colour}`),
          '',
        ].join('\n'),
      ),
    used('foot') && file('.config/foot/foot.ini', footConfig()),
    used('alacritty') &&
      file(
        '.config/alacritty/alacritty.toml',
        ini(
          {
            window: { opacity, padding: `{ x = ${padding}, y = ${padding} }` },
            font: { size, normal: `{ family = "${mono}" }` },
            'colors.primary': { background: `"${p.background}"`, foreground: `"${p.text}"` },
            'colors.cursor': { cursor: `"${p.accent}"`, text: `"${p.accentText}"` },
            'colors.selection': { background: `"${p.accent}"`, text: `"${p.accentText}"` },
            'colors.normal': named(0),
            'colors.bright': named(8),
          },
          ' = ',
        ),
      ),
    used('xfce4-terminal') &&
      channel('xfce4-terminal', {
        'font-name': `${mono} ${size}`,
        'font-use-system': false,
        'misc-menubar-default': false,
        'color-use-theme': false,
        'color-background': p.background,
        'color-foreground': p.text,
        'color-cursor-use-default': false,
        'color-cursor': p.accent,
        'color-palette': colours.join(';'),
        'background-mode': opacity < 1 ? 'TERMINAL_BACKGROUND_TRANSPARENT' : 'TERMINAL_BACKGROUND_SOLID',
        'background-darkness': opacity,
      }),
    used('konsole') &&
      file('.config/konsolerc', ini({ 'Desktop Entry': { DefaultProfile: 'Distrosmith.profile' } })),
    used('konsole') &&
      file(
        '.local/share/konsole/Distrosmith.profile',
        ini({
          Appearance: { ColorScheme: 'Distrosmith', Font: qtFont(mono, size) },
          General: { Name: 'Distrosmith', Parent: 'FALLBACK/', TerminalMargin: padding },
        }),
      ),
    used('konsole') && file('.local/share/konsole/Distrosmith.colorscheme', konsoleScheme()),
    used('qterminal') && file('.config/qterminal.org/color-schemes/Distrosmith.colorscheme', konsoleScheme()),
    used('qterminal') &&
      file(
        '.config/qterminal.org/qterminal.ini',
        ini({
          General: {
            colorScheme: 'Distrosmith',
            fontFamily: mono,
            fontSize: size,
            TerminalMargin: padding,
            TerminalTransparency: Math.round((1 - opacity) * 100),
            MenuVisible: false,
            HideTabBarWithOneTab: true,
            AskOnExit: false,
          },
        }),
      ),
    // Newer versions leave the chosen theme aside, but still read the user's own rules.
    used('gnome-terminal') &&
      file(
        '.config/gtk-3.0/gtk.css',
        `terminal-window menubar, terminal-window scrollbar { background-color: ${p.background}; color: ${p.text}; border-color: ${p.border}; }
terminal-window scrollbar slider { background-color: ${p.muted}; }
`,
      ),
  ].filter((entry) => entry !== false);
  const profile = 'org/gnome/terminal/legacy/profiles:/:b1dcc9dd-5262-4d8d-a863-c897e6d979b9';
  const dconf: Record<string, string> = used('gnome-terminal')
    ? {
        [`${profile}/use-theme-colors`]: 'false',
        [`${profile}/background-color`]: quoted(p.background),
        [`${profile}/foreground-color`]: quoted(p.text),
        [`${profile}/palette`]: `[${colours.map(quoted).join(', ')}]`,
        [`${profile}/font`]: quoted(`${mono} ${size}`),
        [`${profile}/use-system-font`]: 'false',
      }
    : {};
  return { home, dconf };
};
